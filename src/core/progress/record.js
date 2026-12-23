// Recording an answer, rounds of an exercise and the progress per chapter. Pure: every function
// that changes something takes the state and returns a new one.
import { isGradable } from '../items/index.js';
import { shuffle } from '../content/build.js';
import { answerHash, exKey, itemId, itemKey, itemRecord, gradable, srsKey, srsRecord } from './schema.js';
import { nextSrs, SLIP_STEPS, withDay, withGoalDay } from './srs.js';

/**
 * A long task (steps) with at most one step not correct at the first attempt: see nextSrs.
 * shown: the number of steps that were really asked (only a few in the review, issue #97).
 */
function isSlip(item, status, share, shown) {
  if (item?.type !== 'steps' || (status !== 'wrong' && status !== 'revealed') || !(share > 0)) return false;
  const n = shown ?? item.steps.filter(isGradable).length;
  return n >= SLIP_STEPS && share >= (n - 1) / n - 1e-9;
}

/**
 * @param opts.outside  true if the item was done outside its own exercise (test, mix, review)
 * @param opts.review   true if the item was done in the daily review (r: 1, counts for the daily goal)
 * @param opts.share    for an item with several fields or steps that was not correct at the first attempt: the
 *                      share that was correct at the first attempt (0–1), also if a step was revealed. Counts
 *                      proportionally in the score (p). For a long task with at most one step wrong the review
 *                      card stays in its box (isSlip).
 * @param opts.shown    for a shortened task (review): the number of steps asked.
 */
export function recordItem(state, ch, ex, idx, status, { outside = false, review = false, share, shown, now = Date.now() } = {}) {
  const key = itemKey(ch, ex, idx);
  const h = answerHash(ex.items[idx]);
  const srs = state.srs ?? {};
  const card = srsKey(ch, ex, idx);
  const prev = srsRecord(state, ch, ex, idx);
  const next = nextSrs(prev, status, now, { slip: isSlip(ex.items[idx], status, share, shown) });
  const out = {
    ...state,
    items: { ...state.items, [key]: { s: status, at: now, h, ...(outside ? { x: 1 } : {}), ...(review ? { r: 1 } : {}), ...((status === 'wrong' || status === 'revealed') && share > 0 ? { p: Math.round(share * 100) / 100 } : {}) } },
    srs: next && next !== prev ? { ...srs, [card]: ex.generated ? next : { ...next, h } } : srs,
    days: withDay(state.days, now),
  };
  return review ? withGoalDay(out, now) : out;
}

/** The item numbers (idx) of the current round: all items, or the chosen subset (pick). */
function roundIndices(ex, rec) {
  const all = ex.items.map((_, idx) => idx);
  if (!rec?.pick) return all;
  const ids = new Set(rec.pick.map(String));
  return all.filter((idx) => ids.has(String(itemId(ex, idx))));
}

/** Points for one item: 1 if it was correct at the first attempt, otherwise the share that was correct then. */
const points = (r) => (r?.s === 'good' ? 1 : r?.p ?? 0);

/** Which items are already done in the current round? inRound(idx): does this item belong to the round? */
export function runState(state, ch, ex) {
  const rec = state.ex[exKey(ch, ex.id)];
  const start = rec?.runStart;
  const indices = roundIndices(ex, rec);
  const inRound = new Set(indices);
  const done = new Map();
  if (start) {
    indices.forEach((idx) => {
      const r = itemRecord(state, ch, ex, idx);
      if (r && r.at >= start && !r.x) done.set(idx, r.s);
    });
  }
  return { started: !!start, done, total: indices.length, inRound: (idx) => inRound.has(idx), points: (idx) => (done.has(idx) ? points(itemRecord(state, ch, ex, idx)) : 0) };
}

/**
 * Picks the items for a round of a long exercise: first items you have never done, then items that
 * went wrong or whose answer you revealed, then the rest.
 * Random within a group. Returns item numbers (idx), in the order of the exercise.
 */
export function pickRound(state, ch, ex, size, rand = Math.random) {
  const groups = [[], [], []];
  ex.items.forEach((item, idx) => {
    if (!isGradable(item)) return;
    const r = itemRecord(state, ch, ex, idx);
    groups[!r ? 0 : r.s === 'wrong' || r.s === 'revealed' ? 1 : 2].push(idx);
  });
  // Only what is new or went wrong, even if that is less than a whole round. Only when everything is
  // correct does it become a review round with items you already knew.
  const due = [...shuffle(groups[0], rand), ...shuffle(groups[1], rand)];
  return (due.length ? due : shuffle(groups[2], rand)).slice(0, size).sort((a, b) => a - b);
}

/** Progress over a whole long exercise (all rounds): done, still new, last time wrong or revealed. */
export function roundProgress(state, ch, ex) {
  const all = gradable(ex);
  let seen = 0;
  let wrong = 0;
  for (const { idx } of all) {
    const r = itemRecord(state, ch, ex, idx);
    if (!r) continue;
    seen += 1;
    if (r.s === 'wrong' || r.s === 'revealed') wrong += 1;
  }
  return { total: all.length, seen, fresh: all.length - seen, wrong };
}

/**
 * Items of an exercise that do not count (yet): never done (e.g. added later, or not yet had their turn
 * in a word list), or done when the correct answer was still different.
 * Returns item numbers (idx). These are exactly the items missing in chapterProgress.
 */
export function openItems(state, ch, ex) {
  return ex.items.map((_, idx) => idx).filter((idx) => !itemRecord(state, ch, ex, idx));
}

/** Starts a new round; pick (item numbers) limits the round to those items. */
export function startRun(state, ch, ex, pick = null, now = Date.now()) {
  const k = exKey(ch, ex.id);
  const { pick: _old, ...rest } = state.ex[k] ?? { best: 0 };
  const rec = { ...rest, runStart: now, at: now, ...(pick ? { pick: pick.map((idx) => itemId(ex, idx)) } : {}) };
  return { ...state, ex: { ...state.ex, [k]: rec } };
}

/** A long exercise that goes in rounds (word list with roundSize). */
export const isRoundBased = (ex) => !!ex.roundSize && ex.items.length > ex.roundSize;

/**
 * Makes sure there is a current round and returns it. A new round starts if there is none yet, if the
 * previous one is finished, or with restart. Which items: for a long exercise a round (pickRound); for an
 * already completed exercise with new or changed items only those; otherwise all.
 * → { state, run, partial }
 */
export function prepareRun(state, ch, ex, { restart = false, rand = Math.random, now = Date.now() } = {}) {
  let run = runState(state, ch, ex);
  const partial = isRoundBased(ex);
  if (restart || !run.started || run.done.size >= run.total) {
    const openOnly = !partial && !restart && getResult(state, ch, ex.id)?.completedAt ? openItems(state, ch, ex) : [];
    state = startRun(state, ch, ex, partial ? pickRound(state, ch, ex, ex.roundSize, rand) : openOnly.length ? openOnly : null, now);
    run = runState(state, ch, ex);
  }
  return { state, run, partial };
}

/** Closes a round. → { state, score, total, firstTry } (score of this round, with partial points; firstTry: items correct at the first attempt) */
export function completeRun(state, ch, ex, now = Date.now()) {
  const run = runState(state, ch, ex);
  const items = gradable(ex).filter(({ idx }) => run.inRound(idx));
  // Score with partial points for items with several fields; to two decimals.
  const score = Math.round(items.reduce((n, { idx }) => n + run.points(idx), 0) * 100) / 100;
  const total = items.length;
  const firstTry = items.filter(({ idx }) => run.done.get(idx) === 'good').length;
  const k = exKey(ch, ex.id);
  const prev = state.ex[k] ?? { best: 0 };
  let rec;
  if (!prev.pick) {
    const ratio = total ? score / total : 1;
    rec = { best: Math.max(prev.best ?? 0, ratio), score, total, completedAt: now, at: now };
  } else {
    // Round of a long exercise: only completed when every item has been done once. The best score
    // then applies to the whole exercise (last attempt per item), not to this round.
    const all = gradable(ex);
    const records = all.map(({ idx }) => itemRecord(state, ch, ex, idx));
    const complete = records.every(Boolean);
    const whole = all.length ? records.reduce((n, r) => n + points(r), 0) / all.length : 1;
    // Skipped after the placement test and now finished by the learner: from now on it counts as their own result.
    const { pick: _round, runStart: _start, placed, ...rest } = prev;
    rec = {
      ...rest,
      ...(placed && !complete ? { placed } : {}),
      score,
      total,
      best: complete ? Math.max(prev.best ?? 0, whole) : prev.best ?? 0,
      at: now,
      ...(complete ? { completedAt: now } : {}),
    };
  }
  return { state: { ...state, ex: { ...state.ex, [k]: rec } }, score, total, firstTry };
}

export const getResult = (state, ch, exId) => state.ex[exKey(ch, exId)] ?? null;

/**
 * Progress of a chapter: completed exercises and answered items. The items of an exercise that was
 * skipped after the placement test count as done.
 */
export function chapterProgress(state, chapter) {
  const exercises = chapter.exercises ?? [];
  let itemsDone = 0;
  let itemsTotal = 0;
  let completed = 0;
  for (const ex of exercises) {
    const res = state.ex[exKey(chapter.chapter, ex.id)];
    if (res?.completedAt) completed++;
    ex.items.forEach((_, idx) => {
      itemsTotal++;
      if (res?.placed || itemRecord(state, chapter.chapter, ex, idx)) itemsDone++;
    });
  }
  return { completed, exercises: exercises.length, itemsDone, itemsTotal };
}

/** Items that went wrong or whose answer was revealed (last attempt). */
export function weakItems(state, chapter) {
  const out = [];
  for (const ex of chapter.exercises ?? []) {
    ex.items.forEach((item, idx) => {
      const r = itemRecord(state, chapter.chapter, ex, idx);
      if (r && (r.s === 'wrong' || r.s === 'revealed')) out.push({ ex, idx, item });
    });
  }
  return out;
}

/**
 * Is an exercise done? Completed, or for a long exercise in rounds (vocabulary): after one round.
 * You practise those further in rounds and in the review, without finishing the whole list first.
 */
export function exerciseDone(state, ch, ex) {
  if (getResult(state, ch.chapter, ex.id)?.completedAt) return true;
  return isRoundBased(ex) && roundProgress(state, ch.chapter, ex).seen >= ex.roundSize;
}

/** All exercises of an (open) chapter done? */
export const chapterDone = (state, c) => c.available && c.exercises?.length > 0 && c.exercises.every((e) => exerciseDone(state, c, e));

/** Has this user done anything yet (an item, flashcard or dictation)? */
export function hasProgress(state) {
  return Object.keys(state.items ?? {}).length > 0 || Object.keys(state.cards ?? {}).length > 0 || Object.keys(state.dictee ?? {}).length > 0
    || Object.keys(state.exams ?? {}).length > 0;
}
