// Geschiedenis van de Leitner-dozen: per dag hoeveel vragen in welke doos zaten. Puur.
//
// state.boxDays = { 'JJJJ-MM-DD': [doos 1, doos 2, …] }: de stand aan het eind van die dag (de laatste keer dat
// er die dag iets veranderde). Een dag staat er alleen als de stand anders was dan de vorige keer: de dozen
// veranderen alleen als je oefent, dus tussen twee dagen in is de stand gewoon die van de vorige.
import { srsStats, today } from './srs.js';

/** Zoveel dagen met een andere stand blijven bewaard (ruim een jaar). */
export const BOX_DAYS = 400;

const latestBefore = (boxDays, date) => {
  let best = null;
  for (const d of Object.keys(boxDays)) if (d < date && (!best || d > best)) best = d;
  return best ? boxDays[best] : null;
};

/** Zet de stand van vandaag in boxDays (entries: de vragen die in de herhaling kunnen komen). */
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

/** Samenvoegen: per dag de stand met de meeste vragen (die van het apparaat dat de meeste voortgang kende). */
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
 * De stand per periode, voor een grafiek. unit: 'day' | 'week' (maandag t/m zondag) | 'month'.
 * Per periode de stand aan het eind ervan (de lopende periode: nu). Periodes vóór de eerste bekende stand
 * vallen weg. current: de stand van nu (telt voor vandaag, ook als die nog niet bewaard is).
 * → [{ start: 'JJJJ-MM-DD', end: 'JJJJ-MM-DD', counts: [doos 1, …] }], oudste eerst, hooguit n.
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
