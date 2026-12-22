// History of the Leitner boxes: per day how many items were in which box. Pure.
//
// state.boxDays = { 'YYYY-MM-DD': [box 1, box 2, …] }: the state at the end of that day (the last time that
// something changed that day). A day is only listed if the state differed from the previous one: the boxes
// only change when you practise, so between two days the state is simply that of the earlier day.
import { srsStats, today } from './srs.js';

/** This many days with a different state are kept (well over a year). */
export const BOX_DAYS = 400;

const latestBefore = (boxDays, date) => {
  let best = null;
  for (const d of Object.keys(boxDays)) if (d < date && (!best || d > best)) best = d;
  return best ? boxDays[best] : null;
};

/** Puts today's state in boxDays (entries: the items that can come up in the review). */
export function withBoxDay(state, entries, now = Date.now()) {
  const counts = srsStats(state, entries).slice(1);
  const t = today(0, now);
  const all = { ...(state.boxDays ?? {}) };
  const before = latestBefore(all, t);
  const same = (a) => a && a.length === counts.length && a.every((n, i) => n === counts[i]);
  if (same(all[t])) return state;
  if (same(before) || (!before && counts.every((n) => !n))) {
    if (!(t in all)) return state;
    delete all[t];
  } else all[t] = counts;
  const keys = Object.keys(all).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - BOX_DAYS))) delete all[k];
  return { ...state, boxDays: all };
}

/** Merging: per day the state with the most items (that of the device that knew the most progress). */
export function mergeBoxDays(a, b) {
  const out = { ...(a ?? {}) };
  const sum = (x) => x.reduce((s, n) => s + n, 0);
  for (const [d, y] of Object.entries(b ?? {})) {
    const x = out[d];
    out[d] = !x || sum(y) > sum(x) || (sum(y) === sum(x) && JSON.stringify(y) > JSON.stringify(x)) ? y : x;
  }
  const keys = Object.keys(out).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - BOX_DAYS))) delete out[k];
  return out;
}

const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (d) => today(0, d.getTime());

/**
 * The state per period, for a chart. unit: 'day' | 'week' (Monday to Sunday) | 'month'.
 * Per period the state at its end (the current period: now). Periods before the first known state
 * are left out. current: the state now (counts for today, even if it has not been saved yet).
 * → [{ start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', counts: [box 1, …] }], oldest first, at most n.
 */
export function boxHistory(boxDays, current, unit, n, now = Date.now()) {
  const t = today(0, now);
  const days = { ...(boxDays ?? {}) };
  if (current && current.some((x) => x)) days[t] = current;
  const dates = Object.keys(days).sort();
  if (!dates.length) return [];
  const first = dates[0];
  const startOf = (d) => {
    const x = new Date(d);
    if (unit === 'week') x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    if (unit === 'month') x.setDate(1);
    return x;
  };
  const step = (d, k) => {
    const x = new Date(d);
    if (unit === 'day') x.setDate(x.getDate() + k);
    else if (unit === 'week') x.setDate(x.getDate() + 7 * k);
    else x.setMonth(x.getMonth() + k);
    return x;
  };
  const out = [];
  let start = startOf(parse(t));
  for (let i = 0; i < n; i++) {
    const end = step(start, 1);
    end.setDate(end.getDate() - 1);
    const endKey = fmt(end) < t ? fmt(end) : t;
    if (endKey < first) break;
    let at = null;
    for (const d of dates) if (d <= endKey) at = d;
    out.push({ start: fmt(start), end: endKey, counts: days[at] });
    start = step(start, -1);
  }
  return out.reverse();
}
