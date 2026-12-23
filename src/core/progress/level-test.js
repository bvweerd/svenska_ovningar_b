// Level test over all chapters: where does someone who already knows some Swedish start? Pure.
//
// The chapters are walked through in order. Per chapter at most three questions, first one to choose and then one or
// two to write:
//   two right → strong · two of three right → shaky · otherwise → notYet
// - Skipping ahead: after QUICK_AFTER strong chapters in a row, one right written answer makes the next one strong too.
// - Stopping early: after STOP_AFTER chapters in a row that are notYet; the rest is not asked.
// "Don't know" counts as not right. Only the choice of the questions depends on chance (rand), never the verdict.
//
// The result says where to start and changes nothing else: no items, review cards, exercises or practice days.
// Two or three questions are too few to mark a chapter; for that there is the placement test per chapter (placement.js).
import { displayAnswer } from '../check/normalize.js';
import { practiceEntries } from '../content/entries.js';
import { isGradable } from '../items/index.js';
import { itemKey } from './schema.js';

export const QUICK_AFTER = 3;
export const STOP_AFTER = 2;
/** A sentence to write has at most this many words: a longer one mostly tests typing. */
const MAX_WORDS = 7;
/** This many earlier questions are avoided in a retake. */
const SEEN = 120;

const topicOf = ({ ex, item }) => item.topic ?? ex.topic;
const keyOf = ({ chapter, ex, idx }) => itemKey(chapter.chapter, ex, idx);

/** 'choose', 'write', or null: not in this test (too long, needs a voice, or gives away all the words). */
function kindOf(item) {
  if (item.type === 'mc') return 'choose';
  if (item.type === 'gap') return item.gaps.length > 1 ? null : item.gaps[0].options ? 'choose' : 'write';
  if (item.type !== 'translate' && item.type !== 'transform') return null;
  return displayAnswer(item.answers).split(/\s+/).length <= MAX_WORDS ? 'write' : null;
}

const pools = new WeakMap();
/**
 * The usable questions of a chapter: only about topics that the chapter itself explains. Not: "Wat zeg je?" and other
 * special kinds (many ways to say it, and here you have one attempt), and the steps towards a text of your own (those make
 * no sense by themselves). → { choose, write }
 */
export function questionPool(chapter) {
  if (!pools.has(chapter)) {
    const own = new Set((chapter.grammar ?? []).map((g) => g.id));
    const pool = { choose: [], write: [] };
    for (const e of practiceEntries([chapter])) {
      const usable = !e.ex.generated && !e.ex.kind && own.has(topicOf(e)) && e.ex.items.every(isGradable);
      const kind = usable ? kindOf(e.item) : null;
      if (kind) pool[kind].push(e);
    }
    pools.set(chapter, pool);
  }
  return pools.get(chapter);
}

/** The chapters that can be tested, in order. */
export const testable = (chapters) => chapters.filter((c) => questionPool(c).choose.length && questionPool(c).write.length);

/** The kinds of question in a chapter, in order of asking. */
const KINDS = ['choose', 'write', 'write'];
const KINDS_QUICK = ['write', 'choose', 'write'];

function verdict(answers, quick) {
  const good = answers.filter((a) => a.ok).length;
  if (quick && answers.length === 1 && good) return 'strong';
  if (answers.length === 2 && good !== 1) return good ? 'strong' : 'notYet';
  if (answers.length >= 3) return good >= 2 ? 'shaky' : 'notYet';
  return null;
}

/**
 * Where is the test after these answers? answers: [{ k: item key, ok }]
 * → { verdicts: Map(number → { s, good, total }), next: { chapter, kind } | null }   (next null: the test is done)
 */
export function walk(chapters, answers) {
  const verdicts = new Map();
  const list = [];
  for (const chapter of testable(chapters)) {
    if (list.length >= STOP_AFTER && list.slice(-STOP_AFTER).every((s) => s === 'notYet')) break;
    const own = answers.filter((a) => a.k.startsWith(`${chapter.chapter}/`));
    const quick = list.length >= QUICK_AFTER && list.slice(-QUICK_AFTER).every((s) => s === 'strong');
    const s = verdict(own, quick);
    if (!s) return { verdicts, next: { chapter, kind: (quick ? KINDS_QUICK : KINDS)[own.length] } };
    list.push(s);
    verdicts.set(chapter.chapter, { s, good: own.filter((a) => a.ok).length, total: own.length });
  }
  return { verdicts, next: null };
}

/**
 * The chapter to start with: the border with the most strong chapters before it and the most notYet ones from there on
 * (what was not asked is notYet; shaky counts for neither side; at a tie the earliest). So one slip in a chapter that you
 * otherwise know does not send you back. Null: the border is after the last chapter.
 */
export function startChapter(chapters, verdicts) {
  const list = testable(chapters).map((c) => ({ no: c.chapter, s: verdicts.get(c.chapter)?.s ?? 'notYet' }));
  let score = list.filter((c) => c.s === 'notYet').length;
  let best = { score, no: list[0]?.no ?? null };
  list.forEach((c, i) => {
    score += { strong: 1, shaky: 0, notYet: -1 }[c.s];
    if (score > best.score) best = { score, no: list[i + 1]?.no ?? null };
  });
  return best.no;
}

const any = (list, rand) => list[Math.floor(rand() * list.length)];

/** A question that was not asked before, and in this chapter about another topic: both only where that is possible. */
function draw({ chapter, kind }, run, rand) {
  const pool = questionPool(chapter)[kind];
  const asked = new Set(run.answers.map((a) => a.k));
  const seen = new Set(run.seen);
  const prefer = (list, test) => { const some = list.filter(test); return some.length ? some : list; };
  const fresh = prefer(prefer(pool, (e) => !asked.has(keyOf(e))), (e) => !asked.has(keyOf(e)) && !seen.has(keyOf(e)));
  const topics = new Set([...questionPool(chapter).choose, ...questionPool(chapter).write].filter((e) => asked.has(keyOf(e))).map(topicOf));
  const list = prefer(fresh, (e) => !topics.has(topicOf(e)));
  // First the topic, then the question: otherwise the topic with the most questions comes up most.
  const topic = any([...new Set(list.map(topicOf))], rand);
  return any(list.filter((e) => topicOf(e) === topic), rand);
}

const withTest = (state, levelTest) => ({ ...state, levelTest });

/** Go on after the answers so far: the next question, or the result. */
function proceed(state, run, chapters, now, rand) {
  const { last } = state.levelTest;
  const { verdicts, next } = walk(chapters, run.answers);
  if (next) return withTest(state, { ...(last ? { last } : {}), run: { ...run, at: now, now: keyOf(draw(next, run, rand)) } });
  return withTest(state, { last: {
    startedAt: run.startedAt,
    at: now,
    chapters: Object.fromEntries(verdicts),
    start: startChapter(chapters, verdicts),
    seen: [...run.seen, ...run.answers.map((a) => a.k)].slice(-SEEN),
  } });
}

/** Start (again). The questions of earlier tests, and of a test that was broken off, come last. */
export function startTest(state, chapters, now = Date.now(), rand = Math.random) {
  const { run, last } = state.levelTest ?? {};
  const seen = [...(run?.seen ?? last?.seen ?? []), ...(run?.answers ?? []).map((a) => a.k)].slice(-SEEN);
  return proceed({ ...state, levelTest: state.levelTest ?? {} }, { startedAt: now, answers: [], seen }, chapters, now, rand);
}

/** Process the answer to question k. An answer to another question than the current one (other tab, sync) is ignored. */
export function answerTest(state, chapters, k, ok, now = Date.now(), rand = Math.random) {
  const run = state.levelTest?.run;
  if (run?.now !== k) return state;
  return proceed(state, { ...run, answers: [...run.answers, { k, ok: !!ok }] }, chapters, now, rand);
}

/** The current question as { chapter, ex, idx, item }, or null: no test in progress, or the question no longer exists. */
export function currentQuestion(state, chapters) {
  const k = state.levelTest?.run?.now;
  const chapter = k && testable(chapters).find((c) => k.startsWith(`${c.chapter}/`));
  return (chapter && [...questionPool(chapter).choose, ...questionPool(chapter).write].find((e) => keyOf(e) === k)) || null;
}

/** Continue a test: the same question again, or another one if that question disappeared in a new version. */
export function resumeTest(state, chapters, now = Date.now(), rand = Math.random) {
  const run = state.levelTest?.run;
  return !run || currentQuestion(state, chapters) ? state : proceed(state, run, chapters, now, rand);
}
