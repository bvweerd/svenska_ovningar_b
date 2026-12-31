// Review with intervals (Leitner boxes), practice days and the streak. Pure.
import { itemKey, itemRecord, srsKey, srsRecord } from './schema.js';

/**
 * Number of days until the next review, per box. Widely spaced: whoever still knows something after ten
 * days does not have to review it after two. Box 0 is not used.
 */
export const INTERVALS = [0, 1, 4, 10, 25, 60, 150, 365];
const MAX_BOX = INTERVALS.length - 1;
/** Correct at the first attempt the very first time: straight to this box (back in ten days). */
export const FIRST_BOX = 3;
/** An item goes back this many boxes after a mistake (not all the way to the start: something has stuck). */
export const LAPSE = 2;
/** From this many graded steps a task is long: one wrong step then costs no boxes (see nextSrs). */
export const SLIP_STEPS = 3;
const DAY = 86400000;

/** Local date as 'YYYY-MM-DD'. */
export function today(offsetDays = 0, now = Date.now()) {
  const d = new Date(now);
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The highest box whose waiting time fits within `days` days (at least 1). */
function boxFor(days) {
  let box = 1;
  while (box < MAX_BOX && INTERVALS[box + 1] <= days) box++;
  return box;
}
const card = (box, now) => ({ box, due: today(INTERVALS[box], now), at: now });

/**
 * Next state of a review card (an item, or a word for the word list).
 * - First time: correct at the first attempt → box FIRST_BOX, otherwise box 1 (tomorrow).
 * - Wrong or answer revealed → back LAPSE boxes (at least box 1).
 * - Correct while the card was not due yet (again on the same day, exercise repeated) → nothing:
 *   recalling early does little for remembering.
 * - Correct on or after the day → one box up; whoever remembered it much longer than the waiting time
 *   moves on at once (the box that matches the time that has really passed).
 * - slip: a long task with at most one wrong step (see SLIP_STEPS) → same box, the waiting time starts
 *   again: otherwise one typo would mean doing the whole task again tomorrow.
 * at: when the card was last updated (for that elapsed time and for merging).
 */
export function nextSrs(prev, status, now = Date.now(), { slip = false } = {}) {
  if (status === 'free') return prev ?? null;
  if (!prev) return card(status === 'good' ? FIRST_BOX : 1, now);
  if (status !== 'good') return card(slip ? prev.box : Math.max(1, prev.box - LAPSE), now);
  if (prev.due > today(0, now)) return prev;
  const elapsed = prev.at ? Math.floor((now - prev.at) / DAY) : INTERVALS[prev.box];
  return card(Math.min(MAX_BOX, Math.max(prev.box, boxFor(elapsed)) + 1), now);
}

/** Adds today as a practice day (the last 400 days). */
export function withDay(days, now = Date.now()) {
  const t = today(0, now);
  const list = days ?? [];
  return list[list.length - 1] === t ? list : [...list.filter((d) => d !== t), t].slice(-400);
}

/**
 * Review cards that are due today (or earlier): one item per card. For a word that is the item about that
 * word that you have not done for the longest time, so that the form varies; an item in which you only
 * recognise the word (ex.receptive, almost always correct) or apply a rule you know by now (item.lastResort,
 * a regular definite form or plural) only if there is nothing else.
 * Order: lowest box first (you forget those fastest), then the oldest.
 * @param entries [{ chapter, ex, idx, item }]
 */
export function dueItems(state, entries, date = today()) {
  const cards = new Map();
  const last = (e) => !!(e.ex.receptive || e.item.lastResort);
  const lastAt = (e) => itemRecord(state, e.chapter.chapter, e.ex, e.idx)?.at ?? 0;
  for (const e of entries) {
    const rec = srsRecord(state, e.chapter.chapter, e.ex, e.idx);
    if (!rec || rec.due > date) continue;
    const key = srsKey(e.chapter.chapter, e.ex, e.idx);
    const prev = cards.get(key);
    const better = !prev || (last(prev) !== last(e) ? last(prev) : lastAt(e) < lastAt(prev));
    if (better) cards.set(key, { ...e, rec });
  }
  return [...cards.values()].sort((a, b) => a.rec.box - b.rec.box || (a.rec.due < b.rec.due ? -1 : a.rec.due > b.rec.due ? 1 : 0));
}

/** Items you already know: in box minBox or higher (current answer). */
export function knownEntries(state, entries, minBox = FIRST_BOX) {
  return entries.filter((e) => (srsRecord(state, e.chapter.chapter, e.ex, e.idx)?.box ?? 0) >= minBox);
}

/**
 * The daily goal: everything that is due today, but at most this many items. Whoever wants to can do more.
 * (With the wide intervals there are usually fewer due if you practise daily.)
 */
export const DAILY_GOAL = 60;

/**
 * Review items done today: derived from the answers themselves (r: 1, see recordItem). This way no separate
 * counter is needed that costs extra data when synchronizing, and two devices add up by themselves.
 */
export function reviewedToday(state, now = Date.now()) {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  let n = 0;
  for (const r of Object.values(state.items ?? {})) if (r.r && r.at >= start) n++;
  return n;
}

/**
 * Adds today to the days on which the daily goal was reached (goalDays, for the badges), as soon as
 * DAILY_GOAL review items have been done today, or everything that was due (dueLeft: what is still due now).
 * Unchanged state if that is already the case or the goal has not been reached yet.
 */
export function withGoalDay(state, now = Date.now(), dueLeft = Infinity) {
  const t = today(0, now);
  const list = state.goalDays ?? [];
  const n = reviewedToday(state, now);
  if (list.includes(t) || !n || (n < DAILY_GOAL && dueLeft > 0)) return state;
  return { ...state, goalDays: [...list, t].slice(-400) };
}

/** Today's goal: what has been reviewed plus what is still due, at most DAILY_GOAL. */
export const todayGoal = (state, dueCount, now = Date.now()) => Math.min(DAILY_GOAL, reviewedToday(state, now) + dueCount);

/** How many review items are still left for today's goal (at most what is due). */
export const reviewLeft = (state, dueCount, now = Date.now()) => Math.max(0, Math.min(dueCount, DAILY_GOAL - reviewedToday(state, now)));

/**
 * Picks n items from the review items (already in order: oldest first) with variety: alternating between
 * different topics, so that you do not get ten items about the same thing in a row.
 * topicOf(entry) → topic.
 */
export function pickReview(due, n, topicOf) {
  const groups = new Map();
  for (const e of due) {
    const t = topicOf(e) ?? '';
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t).push(e);
  }
  const queues = [...groups.values()];
  const out = [];
  while (out.length < n && queues.some((q) => q.length)) {
    for (const q of queues) if (q.length && out.length < n) out.push(q.shift());
  }
  return out;
}

/** How many items are in which box (only known, current items). */
export function srsStats(state, entries) {
  const boxes = Array(INTERVALS.length).fill(0);
  for (const e of entries) {
    const r = srsRecord(state, e.chapter.chapter, e.ex, e.idx);
    if (r) boxes[r.box]++;
  }
  return boxes;
}

/** Number of days practised in a row (up to and including today or yesterday). */
export function streak(state, now = Date.now()) {
  const days = new Set(state.days ?? []);
  let n = 0;
  let offset = days.has(today(0, now)) ? 0 : -1;
  while (days.has(today(offset, now))) {
    n++;
    offset--;
  }
  return { days: n, today: days.has(today(0, now)) };
}

/** At most this many converted cards become due per day (see migrateSrs). */
export const SPREAD = 20;

/**
 * Converts review cards from before the wider intervals (without at). Can always run again: a card with
 * at has already been converted. Also after merging with older progress (import, other device).
 * - Box: the old box for correct-the-first-time was 2, the new one is FIRST_BOX; box 2 and higher move up one.
 * - Word list: the separate items about one word become one card; the item done last counts.
 * - When: last done + the new waiting time (already past: today), but at most SPREAD converted cards per
 *   day; the rest moves on (lowest box first), so that there is no pile due at once.
 * → { state, changed }
 */
export function migrateSrs(state, chapters, now = Date.now()) {
  const old = state.srs ?? {};
  if (!Object.values(old).some((r) => !r.at)) return { state, changed: false };
  const srs = { ...old };
  const fresh = new Map();
  for (const ch of chapters) {
    for (const ex of ch.exercises ?? []) {
      ex.items.forEach((item, idx) => {
        const key = itemKey(ch.chapter, ex, idx);
        const r = old[key];
        if (!r || r.at) return;
        const at = state.items?.[key]?.at ?? now;
        const box = Math.min(MAX_BOX, r.box >= 2 ? r.box + 1 : Math.max(1, r.box));
        const target = srsKey(ch.chapter, ex, idx);
        if (target !== key) delete srs[key];
        if ((srs[target]?.at ?? -1) >= at || (fresh.get(target)?.at ?? -1) >= at) return;
        fresh.set(target, { box, at, ...(ex.generated ? {} : { h: r.h }) });
      });
    }
  }
  // Cards that no longer belong to the content stay as they are (but with at, so that this does not run every time).
  for (const [k, r] of Object.entries(srs)) if (!r.at && !fresh.has(k)) srs[k] = { ...r, at: now };
  // Spread evenly: every card on its own day (or today if that has passed), but at most SPREAD
  // converted cards per day; what does not fit moves on a day. This way not everything learned in
  // the same week comes back on the same day.
  const dayOf = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  const base = dayOf(today(0, now));
  const list = [...fresh].map(([k, c]) => [k, c, Math.max(0, Math.round((dayOf(today(INTERVALS[c.box], c.at)) - base) / DAY))]);
  list.sort((a, b) => a[2] - b[2] || a[1].box - b[1].box || a[1].at - b[1].at);
  const perDay = [];
  for (const [k, c, want] of list) {
    let d = want;
    while ((perDay[d] ?? 0) >= SPREAD) d++;
    perDay[d] = (perDay[d] ?? 0) + 1;
    srs[k] = { ...c, due: today(d, now) };
  }
  return { state: { ...state, srs }, changed: true };
}
