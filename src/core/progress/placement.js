// Placement test per chapter: whoever already knows the material does not have to go through everything. Pure.
//
// - An item answered correctly goes straight to box PLACED_BOX (only comes back after some days).
// - A topic with at least MIN_PER_TOPIC items in the test, all correct: the exercises about that
//   topic count as completed ("skipped", placed: 1). You can still do them as usual.
// - Can-do ticks do not come by themselves: for those CANDO_SHARE of all items must still be mastered.
import { answerHash, exKey, itemKey, srsKey, srsRecord } from './schema.js';
import { FIRST_BOX, INTERVALS, today, withDay } from './srs.js';

export const PLACED_BOX = FIRST_BOX + 1;
export const PLACEMENT_SIZE = 15;
const MIN_PER_TOPIC = 2;

const topicOf = (ex, item) => item.topic ?? ex.topic ?? 'woordenschat';

/**
 * @param results [{ ex, idx, ok }] the items from the test and whether they were correct at the first attempt
 * → { state, passed: [topic], skipped: [ex] }
 */
export function applyPlacement(state, ch, results, now = Date.now()) {
  const items = { ...state.items };
  const srs = { ...(state.srs ?? {}) };
  const perTopic = new Map();
  for (const { ex, idx, ok } of results) {
    const item = ex.items[idx];
    const t = topicOf(ex, item);
    const p = perTopic.get(t) ?? { good: 0, total: 0 };
    p.total++;
    if (ok) p.good++;
    perTopic.set(t, p);
    if (!ok) continue;
    const key = itemKey(ch.chapter, ex, idx);
    const h = answerHash(item);
    items[key] = { s: 'good', at: now, h, x: 1 };
    const prev = srsRecord({ srs }, ch.chapter, ex, idx);
    if (prev?.box > PLACED_BOX) continue;
    srs[srsKey(ch.chapter, ex, idx)] = { box: PLACED_BOX, due: today(INTERVALS[PLACED_BOX], now), at: now, ...(ex.generated ? {} : { h }) };
  }
  const passed = [...perTopic].filter(([, p]) => p.total >= MIN_PER_TOPIC && p.good === p.total).map(([t]) => t);
  const set = new Set(passed);
  const ex = { ...state.ex };
  const skipped = ch.exercises.filter((e) => e.topic && set.has(e.topic) && !ex[exKey(ch.chapter, e.id)]?.completedAt);
  for (const e of skipped) ex[exKey(ch.chapter, e.id)] = { best: ex[exKey(ch.chapter, e.id)]?.best ?? 0, completedAt: now, at: now, placed: 1 };
  return { state: { ...state, items, srs, ex, days: withDay(state.days, now) }, passed, skipped };
}
