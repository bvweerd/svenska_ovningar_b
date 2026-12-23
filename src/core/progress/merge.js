// Merging two sets of progress (import and synchronization). Pure.
import { empty, VERSION } from './schema.js';
import { mergeBoxDays } from './history.js';

/** The newest of two records; at equal times a fixed choice, so that both sides choose the same one. */
function newest(x, y, time) {
  const tx = time(x);
  const ty = time(y);
  if (tx !== ty) return ty > tx ? y : x;
  return JSON.stringify(y) > JSON.stringify(x) ? y : x;
}

function mergeMap(a, b, pick) {
  const out = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) out[k] = k in out ? pick(out[k], v, k) : v;
  return out;
}

const atOf = (r) => r?.at ?? 0;
const exTime = (r) => r?.at ?? Math.max(r?.completedAt ?? 0, r?.runStart ?? 0);

/** Level test: the newest result, and the newest test in progress unless that was started before the result. */
function mergeLevelTest(a, b) {
  const pick = (x, y) => (x && y ? newest(x, y, atOf) : x ?? y);
  const last = pick(a?.last, b?.last);
  const run = pick(a?.run, b?.run);
  return { ...(last ? { last } : {}), ...(run && !(run.startedAt <= last?.startedAt) ? { run } : {}) };
}

/**
 * Merges two sets of progress without losing anything. a is this device, b the other side.
 * - Per item the latest attempt counts; the Leitner box belongs to that attempt (a word card: the newest).
 * - Per exercise, test, game and part of a mock exam: the newest round, with the highest best score of the two.
 * - Flashcards and dictation: the latest verdict. Practice days and days with the daily goal: both.
 * - Settings (voice, input etc.) belong to the device: those of a stay, b only fills in what is missing.
 * - Badges: both, with the earliest time.
 * - State of the boxes per day: per day the state with the most items.
 */
export function mergeStates(a, b, now = Date.now()) {
  a = { ...empty(), ...a };
  b = { ...empty(), ...b };
  const items = mergeMap(a.items, b.items, (x, y) => newest(x, y, atOf));
  // A card with at (wider intervals) goes before an old one without; two with at: the newest.
  const srs = mergeMap(a.srs, b.srs, (x, y, k) => {
    if (items[k] === b.items[k] && items[k] !== a.items[k]) return y;
    if (items[k] === a.items[k] && items[k] !== b.items[k]) return x;
    if (!!x.at !== !!y.at) return x.at ? x : y;
    return newest(x, y, (r) => r.at ?? 0);
  });
  const best = (x, y, time) => ({ ...newest(x, y, time), best: Math.max(x?.best ?? 0, y?.best ?? 0) });
  const t = mergeMap(a.t, b.t, (x, y) => Math.max(x ?? 0, y ?? 0));
  const byStamp = (prefix) => (x, y, k) => {
    const ta = a.t?.[prefix + k] ?? 0;
    const tb = b.t?.[prefix + k] ?? 0;
    if (ta !== tb) return tb > ta ? y : x;
    return x;
  };
  const prefs = mergeMap(a.prefs, b.prefs, (x, y) => (Array.isArray(x) && Array.isArray(y) ? [...new Set([...x, ...y])] : x));
  return {
    ...b,
    ...a,
    v: VERSION,
    ids: !!(a.ids || b.ids) || undefined,
    items,
    srs,
    ex: mergeMap(a.ex, b.ex, (x, y) => best(x, y, exTime)),
    tests: mergeMap(a.tests, b.tests, (x, y) => best(x, y, atOf)),
    games: mergeMap(a.games, b.games, (x, y) => best(x, y, atOf)),
    exams: mergeMap(a.exams, b.exams, (x, y) => best(x, y, atOf)),
    levelTest: mergeLevelTest(a.levelTest, b.levelTest),
    // A time far in the future (a device clock that is ahead) would always win: then it does not count.
    last: a.last && b.last ? newest(a.last, b.last, (r) => (atOf(r) > now + 3600000 ? 0 : atOf(r))) : a.last ?? b.last ?? null,
    days: [...new Set([...(a.days ?? []), ...(b.days ?? [])])].sort().slice(-400),
    goalDays: [...new Set([...(a.goalDays ?? []), ...(b.goalDays ?? [])])].sort().slice(-400),
    boxDays: mergeBoxDays(a.boxDays, b.boxDays),
    prefs,
    cards: mergeMap(a.cards, b.cards, byStamp('c/')),
    dictee: mergeMap(a.dictee, b.dictee, byStamp('d/')),
    t,
    badges: mergeMap(a.badges, b.badges, (x, y) => Math.min(x ?? Infinity, y ?? Infinity)),
  };
}
