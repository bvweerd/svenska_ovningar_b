// Can-do goals: derived from the review boxes; the learner does not assess anything. Pure.
import { itemRecord, gradable, srsRecord } from './schema.js';
import { FIRST_BOX } from './srs.js';

/** From this box an item counts as mastered: correct the first time (FIRST_BOX) and then once more in the review. */
export const CANDO_BOX = FIRST_BOX + 1;
/** This share of the items about the topics of a goal must be mastered for a tick. */
export const CANDO_SHARE = 0.8;

/** The topic of an item: its own topic, otherwise that of the exercise. */
const topicOf = (ex, item) => item.topic ?? ex.topic;

/** All gradable items of a chapter about these topics. */
export function canDoItems(ch, topics) {
  const set = new Set(topics);
  return ch.exercises.flatMap((ex) => gradable(ex).filter(({ it }) => set.has(topicOf(ex, it))).map(({ it, idx }) => ({ ex, item: it, idx })));
}

/**
 * State of the can-do goals of a chapter. A goal is reached if CANDO_SHARE of its items are in
 * box CANDO_BOX or higher. → [{ text, total, seen, known, share, done }]
 */
export function canDoStatus(state, ch) {
  return (ch.canDo ?? []).map(({ text, topics }) => {
    const list = canDoItems(ch, topics);
    // seen: done at least once (right or wrong); known: mastered (box CANDO_BOX or higher).
    const seen = list.filter(({ ex, idx }) => itemRecord(state, ch.chapter, ex, idx)).length;
    const known = list.filter(({ ex, idx }) => (srsRecord(state, ch.chapter, ex, idx)?.box ?? 0) >= CANDO_BOX).length;
    const share = list.length ? known / list.length : 0;
    return { text, total: list.length, seen, known, share, done: list.length > 0 && share >= CANDO_SHARE };
  });
}

/**
 * Goals that are reached now but not announced before; the new state remembers them as
 * announced. → { state, fresh: [{ nr, text }] } (nr from 1)
 */
export function newCanDo(state, ch) {
  const seen = new Set(state.prefs?.canDoSeen ?? []);
  const fresh = canDoStatus(state, ch)
    .map((s, i) => ({ ...s, nr: i + 1 }))
    .filter((s) => s.done && !seen.has(`${ch.chapter}/${s.nr}`));
  const next = fresh.length
    ? { ...state, prefs: { ...(state.prefs ?? {}), canDoSeen: [...seen, ...fresh.map((s) => `${ch.chapter}/${s.nr}`)] } }
    : state;
  return { state: next, fresh: fresh.map(({ nr, text }) => ({ nr, text })) };
}
