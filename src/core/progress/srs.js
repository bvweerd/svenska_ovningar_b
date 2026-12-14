// Herhaling met intervallen (Leitner-dozen), oefendagen en de reeks. Puur.
import { itemKey, itemRecord, srsKey, srsRecord } from './schema.js';

/**
 * Aantal dagen tot de volgende herhaling, per doos. Ruim gespreid: wie iets na tien dagen nog weet, hoeft
 * het niet na twee dagen al te herhalen. Doos 0 wordt niet gebruikt.
 */
export const INTERVALS = [0, 1, 4, 10, 25, 60, 150, 365];
const MAX_BOX = INTERVALS.length - 1;
/** De allereerste keer in één keer goed: meteen deze doos (over tien dagen terug). */
export const FIRST_BOX = 3;
/** Zoveel dozen gaat een vraag terug bij een fout (niet helemaal naar het begin: er is al iets blijven hangen). */
export const LAPSE = 2;
/** Vanaf zoveel nagekeken stappen is een taak lang: één stap fout kost dan geen dozen (zie nextSrs). */
export const SLIP_STEPS = 3;
const DAY = 86400000;

/** Lokale datum als 'JJJJ-MM-DD'. */
export function today(offsetDays = 0, now = Date.now()) {
  const d = new Date(now);
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** De hoogste doos waarvan de wachttijd binnen `days` dagen past (minstens 1). */
function boxFor(days) {
  let box = 1;
  while (box < MAX_BOX && INTERVALS[box + 1] <= days) box++;
  return box;
}
const card = (box, now) => ({ box, due: today(INTERVALS[box], now), at: now });

/**
 * Volgende stand van een herhaalkaart (een vraag, of bij de woordenlijst een woord).
 * - Eerste keer: in één keer goed → doos FIRST_BOX, anders doos 1 (morgen).
 * - Fout of antwoord bekeken → LAPSE dozen terug (minstens doos 1).
 * - Goed terwijl de kaart nog niet aan de beurt was (zelfde dag nog eens, oefening overgedaan) → niets:
 *   vroeg ophalen levert voor het onthouden weinig op.
 * - Goed op of na de dag → een doos hoger; wie hem veel langer onthouden heeft dan de wachttijd, gaat
 *   meteen verder (de doos na de tijd die echt verstreken is).
 * - slip: een lange taak met hooguit één stap fout (zie SLIP_STEPS) → zelfde doos, de wachttijd begint
 *   opnieuw: anders moet je om één tikfout de hele taak morgen weer doen.
 * at: wanneer de kaart voor het laatst bijgewerkt is (voor die verstreken tijd en voor samenvoegen).
 */
export function nextSrs(prev, status, now = Date.now(), { slip = false } = {}) {
  if (status === 'free') return prev ?? null;
  if (!prev) return card(status === 'good' ? FIRST_BOX : 1, now);
  if (status !== 'good') return card(slip ? prev.box : Math.max(1, prev.box - LAPSE), now);
  if (prev.due > today(0, now)) return prev;
  const elapsed = prev.at ? Math.floor((now - prev.at) / DAY) : INTERVALS[prev.box];
  return card(Math.min(MAX_BOX, Math.max(prev.box, boxFor(elapsed)) + 1), now);
}

/** Vandaag als oefendag erbij (de laatste 400 dagen). */
export function withDay(days, now = Date.now()) {
  const t = today(0, now);
  const list = days ?? [];
  return list[list.length - 1] === t ? list : [...list.filter((d) => d !== t), t].slice(-400);
}

/**
 * Herhaalkaarten die vandaag (of eerder) aan de beurt zijn: per kaart één vraag. Bij een woord is dat de
 * vraag over dat woord die je het langst niet gemaakt hebt, zodat de vorm afwisselt; een vraag waarin je
 * het woord alleen herkent (ex.receptive, bijna altijd goed) alleen als er niets anders is.
 * Volgorde: laagste doos eerst (die vergeet je het snelst), dan de oudste.
 * @param entries [{ chapter, ex, idx, item }]
 */
export function dueItems(state, entries, date = today()) {
  const cards = new Map();
  const lastAt = (e) => itemRecord(state, e.chapter.chapter, e.ex, e.idx)?.at ?? 0;
  for (const e of entries) {
    const rec = srsRecord(state, e.chapter.chapter, e.ex, e.idx);
    if (!rec || rec.due > date) continue;
    const key = srsKey(e.chapter.chapter, e.ex, e.idx);
    const prev = cards.get(key);
    const better = !prev || (!!prev.ex.receptive !== !!e.ex.receptive ? prev.ex.receptive : lastAt(e) < lastAt(prev));
    if (better) cards.set(key, { ...e, rec });
  }
  return [...cards.values()].sort((a, b) => a.rec.box - b.rec.box || (a.rec.due < b.rec.due ? -1 : a.rec.due > b.rec.due ? 1 : 0));
}

/** Vragen die je al kent: in doos minBox of hoger (actueel antwoord). */
export function knownEntries(state, entries, minBox = FIRST_BOX) {
  return entries.filter((e) => (srsRecord(state, e.chapter.chapter, e.ex, e.idx)?.box ?? 0) >= minBox);
}

/**
 * Het dagdoel: alles wat vandaag klaarstaat, maar hooguit zoveel vragen. Wie wil, doet er meer.
 * (Met de ruime intervallen staan er bij dagelijks oefenen meestal minder klaar.)
 */
export const DAILY_GOAL = 60;

/**
 * Herhaalvragen die vandaag gemaakt zijn: afgeleid uit de antwoorden zelf (r: 1, zie recordItem). Zo is
 * er geen aparte teller die bij synchroniseren extra data kost, en tellen twee apparaten vanzelf samen.
 */
export function reviewedToday(state, now = Date.now()) {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  let n = 0;
  for (const r of Object.values(state.items ?? {})) if (r.r && r.at >= start) n++;
  return n;
}

/**
 * Zet vandaag bij de dagen met het dagdoel gehaald (goalDays, voor de prestaties), zodra er vandaag
 * DAILY_GOAL herhaalvragen gemaakt zijn, of alles wat klaarstond (dueLeft: wat er nu nog klaarstaat).
 * Ongewijzigde toestand als dat al zo is of nog niet gehaald.
 */
export function withGoalDay(state, now = Date.now(), dueLeft = Infinity) {
  const t = today(0, now);
  const list = state.goalDays ?? [];
  const n = reviewedToday(state, now);
  if (list.includes(t) || !n || (n < DAILY_GOAL && dueLeft > 0)) return state;
  return { ...state, goalDays: [...list, t].slice(-400) };
}

/** Hoeveel herhaalvragen er vandaag nog op het dagdoel staan (hooguit wat er klaarstaat). */
export const todayGoal = (state, dueCount, now = Date.now()) => Math.min(DAILY_GOAL, reviewedToday(state, now) + dueCount);

export const reviewLeft = (state, dueCount, now = Date.now()) => Math.max(0, Math.min(dueCount, DAILY_GOAL - reviewedToday(state, now)));

/**
 * Kiest n vragen uit de herhaalvragen (al op volgorde: oudste eerst) met afwisseling: om en om uit
 * verschillende onderwerpen, zodat er niet tien vragen over hetzelfde achter elkaar komen.
 * topicOf(entry) → onderwerp.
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

/** Hoeveel vragen zitten in welke doos (alleen bekende, actuele vragen). */
export function srsStats(state, entries) {
  const boxes = Array(INTERVALS.length).fill(0);
  for (const e of entries) {
    const r = srsRecord(state, e.chapter.chapter, e.ex, e.idx);
    if (r) boxes[r.box]++;
  }
  return boxes;
}

/** Aantal dagen op rij geoefend (tot en met vandaag of gisteren). */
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

/**
 * Zet herhaalkaarten van vóór de ruimere intervallen (zonder at) om. Kan altijd opnieuw draaien: een
 * kaart met at is al omgezet. Ook na samenvoegen met een oudere voortgang (import, ander apparaat).
 * - Doos: de oude eerste-keer-goed-doos was 2, de nieuwe is FIRST_BOX; doos 2 en hoger schuiven één op.
 * - Woordenlijst: de losse vragen over één woord worden één kaart; de laatst gemaakte vraag telt.
 * - Wanneer: laatst gemaakt + de nieuwe wachttijd (al voorbij: vandaag), maar hooguit SPREAD omgezette
 *   kaarten per dag; de rest schuift door (laagste doos eerst), zodat er geen berg tegelijk klaarstaat.
 * → { state, changed }
 */
export const SPREAD = 20;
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
  // Kaarten die niet meer bij de inhoud horen, blijven zoals ze zijn (maar met at, zodat dit niet steeds opnieuw loopt).
  for (const [k, r] of Object.entries(srs)) if (!r.at && !fresh.has(k)) srs[k] = { ...r, at: now };
  // Gelijkmatig verdelen: elke kaart op zijn eigen dag (of vandaag als die al voorbij is), maar hooguit
  // SPREAD omgezette kaarten per dag; wat niet past, schuift een dag door. Zo komt niet alles wat in
  // dezelfde week geleerd is, op dezelfde dag terug.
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
