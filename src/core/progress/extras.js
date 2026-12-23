// Tests, quick rounds, settings, "continue where you were", flashcards and dictation. Pure.
import { withDay } from './srs.js';
import { shuffle } from '../content/build.js';

export function saveTest(state, ch, score, total, perTopic, now = Date.now()) {
  const prev = state.tests?.[ch];
  const ratio = total ? score / total : 0;
  const tests = { ...(state.tests ?? {}), [ch]: { best: Math.max(prev?.best ?? 0, ratio), last: ratio, perTopic, at: now } };
  return { ...state, tests, days: withDay(state.days, now) };
}

export const getTest = (state, ch) => state.tests?.[ch] ?? null;

/** Save a game score. → { state, record } (record: is it a new record?) */
export function saveGame(state, id, score, now = Date.now()) {
  const prev = state.games?.[id]?.best ?? 0;
  const games = { ...(state.games ?? {}), [id]: { best: Math.max(prev, score), last: score, at: now } };
  return { state: { ...state, games, days: withDay(state.days, now) }, record: score > prev };
}

export const getGame = (state, id) => state.games?.[id] ?? null;

/**
 * Save the result of a part of a mock exam. key: "<exam>/<part>". result: { score, total, wrong, timed, … } for a part
 * that the app scores, { checks, of, words?, timed } for writing and speaking (the learner's own ticks, no score).
 */
export function saveExam(state, key, result, now = Date.now()) {
  const best = result.total ? { best: Math.max(state.exams?.[key]?.best ?? 0, result.score / result.total) } : {};
  return { ...state, exams: { ...(state.exams ?? {}), [key]: { ...result, ...best, at: now } }, days: withDay(state.days, now) };
}
export const getExam = (state, key) => state.exams?.[key] ?? null;

export const getPref = (state, key, fallback) => state.prefs?.[key] ?? fallback;
export const setPref = (state, key, value) => ({ ...state, prefs: { ...(state.prefs ?? {}), [key]: value } });

export const setLast = (state, href, title, now = Date.now()) => ({ ...state, last: { href, title, at: now } });

/** Time stamp for a flashcard or dictation key, so that merging picks the latest verdict. */
const stamp = (state, key, now) => ({ ...(state.t ?? {}), [key]: now });

/** First what is new, then what went wrong; only when that is used up, a review of what was already right. */
function pickDue(keys, statusOf, size, bad, rand) {
  const fresh = keys.filter((k) => !statusOf(k));
  const wrong = keys.filter((k) => statusOf(k) === bad);
  const due = [...shuffle(fresh, rand), ...shuffle(wrong, rand)];
  return (due.length ? due : shuffle(keys, rand)).slice(0, size);
}

const cardKey = (ch, dir, sv) => `${ch}/${dir}/${sv}`;

/** Result of a flashcard (the app grades): only the first choice per stack counts (see the flashcards). */
export function rateCard(state, ch, dir, sv, known, now = Date.now()) {
  const k = cardKey(ch, dir, sv);
  return {
    ...state,
    cards: { ...(state.cards ?? {}), [k]: known ? 'known' : 'unknown' },
    t: stamp(state, `c/${k}`, now),
    days: withDay(state.days, now),
  };
}

/** Words (Swedish) for the next stack of flashcards. */
export function pickCards(state, ch, dir, words, size, rand = Math.random) {
  const cards = state.cards ?? {};
  return pickDue(words, (sv) => cards[cardKey(ch, dir, sv)], size, 'unknown', rand);
}

export function cardProgress(state, ch, dir, words) {
  const cards = state.cards ?? {};
  const st = words.map((sv) => cards[cardKey(ch, dir, sv)]);
  const known = st.filter((x) => x === 'known').length;
  const unknown = st.filter((x) => x === 'unknown').length;
  return { total: words.length, known, unknown, fresh: words.length - known - unknown };
}

export function recordDictation(state, say, good, now = Date.now()) {
  return {
    ...state,
    dictee: { ...(state.dictee ?? {}), [say]: good ? 'good' : 'wrong' },
    t: stamp(state, `d/${say}`, now),
    days: withDay(state.days, now),
  };
}

/** Sentences or words for a dictation: first new ones, then wrong ones. */
export function pickDictation(state, says, size, rand = Math.random) {
  const d = state.dictee ?? {};
  return pickDue(says, (k) => d[k], size, 'wrong', rand);
}

export function dictationProgress(state, says) {
  const d = state.dictee ?? {};
  const st = says.map((k) => d[k]);
  return { total: says.length, seen: st.filter(Boolean).length, wrong: st.filter((x) => x === 'wrong').length };
}
