// Shape of the progress, keys and answer hash. Pure: no storage.
//
// state = {
//   v: 2,
//   items: { "<chapter>/<exercise>/<item id>": { s: 'good'|'wrong'|'revealed'|'free', at, h, x? } },
//   ex:    { "<chapter>/<exercise>": { best, score, total, completedAt?, runStart?, pick?, at? } },
//   srs:   { "<card key>": { box, due, at, h? } }  (Leitner boxes, see srs.js and srsKey; a word of the
//          word list is one card without h; at is missing on cards from before the wider intervals)
//   last:  { href, title, at },
//   days:  ['YYYY-MM-DD', …]                          (practice days, for the streak)
//   goalDays: ['YYYY-MM-DD', …]                       (days on which the daily review goal was reached)
//   boxDays: { 'YYYY-MM-DD': [box 1, …, box 7] }     (state of the boxes per day, see history.js)
//   tests, games: { id: { best, last, at, perTopic? } }
//   exams: { "<exam>/<part>": { score, total, best, wrong, at, … } or, for writing and speaking, { checks, at, … } }
//                                                     (mock exam, see saveExam in extras.js)
//   levelTest: { run?, last? }                       (level test over all chapters, see level-test.js)
//          run:  { startedAt, at, answers: [{ k: item key, ok }], now: item key, seen: [item key] }
//          last: { startedAt, at, chapters: { "<number>": { s, good, total } }, start, seen }
//   prefs: { … }                                      (settings and messages that were already shown)
//   cards: { "<chapter>/<sv|nl>/<Swedish word>": 'known'|'unknown' }   (flashcards, per direction)
//   dictee: { "<spoken text>": 'good'|'wrong' }
//   t:     { "c/<flashcard key>" | "d/<spoken text>": time }   (for merging, see merge.js)
//   badges: { "<badge id>": time }                    (badges, see core/rewards/badges.js)
//   ids:   true if old progress (by position) has been converted to item ids
// }
// - 'good' = correct at the first attempt, 'wrong' = correct after mistakes, 'revealed' = answer revealed.
// - Every item has a fixed id (content/…yaml, or the Swedish word for vocabulary), so that inserting,
//   removing or moving items does not affect the progress. Without an id: the position in the list.
// - h is a hash of the correct answers; if what is correct changes, the old result no longer counts.
//   A different tip, explanation or wording of the question leaves the progress alone.
// - A "round" of an exercise starts at runStart; items with at >= runStart were done in this round.
// - pick: for a long exercise (roundSize) the item ids of this round; without pick the whole exercise counts.
// - at in ex: last change, so that merging (import, synchronization) picks the newest round.
// - x: 1 = done outside the exercise (test, mix, review): does count as progress,
//   but not as done in the current round of the exercise.
import { hashItem } from '../hash.js';
import { answerPart, isGradable } from '../items/index.js';

export const VERSION = 2;

export const empty = () => ({ v: VERSION, items: {}, ex: {}, last: null, srs: {}, days: [], goalDays: [], boxDays: {}, tests: {}, games: {}, exams: {}, levelTest: {}, prefs: {}, cards: {}, dictee: {}, t: {}, badges: {} });

/** Fills in missing parts (older or partial progress). */
export const normalize = (s) => ({ ...empty(), ...s });

const hashes = new WeakMap();
/** Fingerprint of the correct answers of an item (remembered per item object: the content does not change). */
export function answerHash(item) {
  if (!item || typeof item !== 'object') return hashItem(answerPart(item));
  if (!hashes.has(item)) hashes.set(item, hashItem(answerPart(item)));
  return hashes.get(item);
}

export const exKey = (ch, exId) => `${ch}/${exId}`;
export const itemId = (ex, idx) => ex.items[idx]?.id ?? idx;
export const itemKey = (ch, ex, idx) => `${ch}/${ex.id}/${itemId(ex, idx)}`;
/**
 * Key of the review card (Leitner box) of an item. The items generated from the word list (meaning, translation,
 * en/ett, forms, in a sentence) belong to one word and share one card: "<chapter>/woord/<Swedish word>".
 * Other items each have their own card (the item key).
 */
export const srsKey = (ch, ex, idx) => (ex.generated ? `${ch}/woord/${itemId(ex, idx)}` : itemKey(ch, ex, idx));

/** The review card of an item, or null. For an ordinary item only if the correct answer is still the same. */
export function srsRecord(state, ch, ex, idx) {
  const r = state.srs?.[srsKey(ch, ex, idx)];
  return r && (ex.generated || r.h === answerHash(ex.items[idx])) ? r : null;
}

export const gradable = (ex) => ex.items.map((it, idx) => ({ it, idx })).filter(({ it }) => isGradable(it));

/** Status of one item, or null if it was not done (yet) or was done in an older version. */
export function itemRecord(state, ch, ex, idx) {
  const r = state.items[itemKey(ch, ex, idx)];
  return r && r.h === answerHash(ex.items[idx]) ? r : null;
}

/** Old storage (v1: only per exercise) → v2. */
export function fromV1(old) {
  const state = empty();
  for (const [k, r] of Object.entries(old ?? {})) {
    state.ex[k] = { best: r.best ?? 0, score: r.score, total: r.total, completedAt: r.at };
  }
  return state;
}

/**
 * Converts old progress (stored by the position of an item) to item ids.
 * Works for items that still have the same content as when they were done.
 * → { state, moved } (state unchanged and moved null if it had already been done)
 */
export function migrateToIds(state, chapters) {
  if (state.ids) return { state, moved: null };
  const items = {};
  const srs = {};
  let moved = 0;
  for (const ch of chapters) {
    for (const ex of ch.exercises ?? []) {
      ex.items.forEach((item, idx) => {
        const oldKey = `${ch.chapter}/${ex.id}/${idx}`;
        const newKey = itemKey(ch.chapter, ex, idx);
        const { id: _id, ...withoutId } = item;
        const oldHash = hashItem(withoutId);
        const h = answerHash(item);
        const r = state.items[oldKey];
        if (r && r.h === oldHash) {
          items[newKey] = { ...r, h };
          moved++;
        }
        const q = state.srs?.[oldKey];
        if (q && q.h === oldHash) srs[newKey] = { ...q, h };
      });
    }
  }
  return { state: { ...state, items, srs, ids: true }, moved };
}

/** Only the well-formed parts of the level test: a broken one must not block the rest of an import. */
function levelTestOf(x) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const keys = (v) => Array.isArray(v) && v.every((k) => typeof k === 'string');
  const out = {};
  if (!isObj(x)) return out;
  if (isObj(x.last) && isObj(x.last.chapters) && Object.values(x.last.chapters).every(isObj) && Number.isFinite(x.last.at) && keys(x.last.seen)) out.last = x.last;
  if (isObj(x.run) && Array.isArray(x.run.answers) && keys(x.run.answers.map((a) => a?.k)) && keys(x.run.seen)) out.run = x.run;
  return out;
}

/** Checks an export (text or object) and returns the progress. Throws an error for an invalid file. */
export function parseProgress(input) {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch {
      data = null; // not JSON at all: same message as below, not the English one of the browser
    }
  }
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const optional = (x) => x === undefined || x === null || isObj(x);
  if (!isObj(data) || data.v !== VERSION || !isObj(data.items) || !isObj(data.ex)
    || !optional(data.srs) || !optional(data.tests) || !optional(data.games) || !optional(data.prefs)
    || !optional(data.cards) || !optional(data.dictee) || !optional(data.t) || !optional(data.badges) || !optional(data.boxDays) || !optional(data.exams)
    || (data.days !== undefined && !Array.isArray(data.days))
    || (data.goalDays !== undefined && !Array.isArray(data.goalDays))) {
    throw new Error('Dit is geen geldig voortgangsbestand.');
  }
  // The page to continue on becomes a link on the start page: accept only pages of this site.
  const last = typeof data.last?.href === 'string' && data.last.href.startsWith('#/') ? data.last : null;
  return normalize({ ...data, last, levelTest: levelTestOf(data.levelTest) });
}
