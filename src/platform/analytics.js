// Anonieme statistieken via GoatCounter: paginabezoeken en events (zoals goed/fout per vraag).
// Geen cookies en geen persoonsgegevens. Bezoekers kunnen het uitzetten op de pagina "Instellingen".
import { GOATCOUNTER_CODE, PATH_PREFIX } from '../config.js';
import { read, write } from './storage.js';

const OPT_OUT_KEY = 'svensk-ovningar:analytics-opt-out';
const COUNTED_KEY = 'svensk-ovningar:analytics-counted';
let loaded = false;
const queue = [];

export const analyticsConfigured = () => !!GOATCOUNTER_CODE;

export const optedOut = () => read(OPT_OUT_KEY) === '1';

export function setOptOut(value) {
  write(OPT_OUT_KEY, value ? '1' : null);
  if (!value) initAnalytics();
}

const active = () => analyticsConfigured() && !optedOut();

function send(data) {
  try {
    window.goatcounter?.count?.(data);
  } catch {
    /* meten mag de site nooit breken */
  }
}

export function initAnalytics() {
  if (!active() || loaded || document.querySelector('script[data-goatcounter]')) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.setAttribute('data-goatcounter', `https://${GOATCOUNTER_CODE}.goatcounter.com/count`);
  s.setAttribute('data-goatcounter-settings', JSON.stringify({ no_onload: true }));
  s.onload = () => {
    loaded = true;
    queue.splice(0).forEach(send);
  };
  document.head.append(s);
}

function push(data) {
  if (!active()) return;
  if (loaded) send(data);
  else if (queue.length < 50) queue.push(data);
}

/** Paginabezoek. path zonder # en zonder query, bijvoorbeeld "/k/1/o/presens-invullen". */
export function trackPage(path, title) {
  push({ path: `${PATH_PREFIX}${pagePath(path)}`, title });
}

/** Wat GoatCounter van een pad te zien krijgt: nooit een koppelcode (#/koppel/<code>). */
export const pagePath = (path) => path.replace(/^\/koppel\/.*/, '/koppel');

/** Event, bijvoorbeeld "vraag/1/presens-invullen/3/fout". */
export function trackEvent(path, title) {
  push({ path: `${PATH_PREFIX}/${path}`, title, event: true });
}

/**
 * Eén keer per browser, zodat het dashboard laat zien hoeveel verschillende browsers de site gebruiken,
 * zonder dat er een id wordt opgeslagen of verstuurd: nieuw/<jjjj-mm> voor een nieuwe browser,
 * nieuw/al-bezig voor een browser die de site al gebruikte voordat er zo geteld werd.
 * Alleen als het onthouden lukt, anders zou elk bezoek als nieuw tellen. Geeft het verstuurde pad of null.
 */
export function trackFirstVisit(alreadyUsed, now = new Date()) {
  if (!active() || read(COUNTED_KEY) || !write(COUNTED_KEY, '1')) return null;
  const path = alreadyUsed ? 'nieuw/al-bezig' : `nieuw/${now.toISOString().slice(0, 7)}`;
  trackEvent(path);
  return path;
}

/**
 * Een event hooguit één keer per dag per browser (en per site: beide sites delen de opslag in de browser), voor tellingen
 * „per leerling per dag” zonder id. Alleen als het onthouden lukt. Geeft het verstuurde pad of null.
 */
export function trackDaily(name, path, now = new Date()) {
  const key = `svensk-ovningar:analytics-daily${PATH_PREFIX}:${name}`;
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (!active() || read(key) === day || !write(key, day)) return null;
  trackEvent(path);
  return path;
}

/** Korte omschrijving van een vraag voor in het dashboard. */
// Tabel: de eerste kolom („prata, köpa, …”), anders zou er alleen „table” staan (issue #39).
const tableSummary = (item) => {
  const firsts = item.rows?.map((row) => row[0]).filter((c) => typeof c === 'string');
  return firsts?.length ? firsts.join(', ') : undefined;
};

export function itemSummary(item) {
  const raw = item.prompt ?? item.text ?? item.statement ?? item.sentence ?? item.time ?? item.steps?.[0]?.prompt ?? item.steps?.[0]?.text ?? tableSummary(item) ?? item.type;
  const s = String(raw).replace(/\*\*|\*|___/g, '…').replace(/\s+/g, ' ').trim();
  return s.length > 70 ? `${s.slice(0, 67)}…` : s;
}

export const STATUS_LABEL = { good: 'goed', wrong: 'fout', revealed: 'bekeken', free: 'geschreven' };

export const scoreBucket = (ratio) => (ratio >= 0.8 ? '80-100' : ratio >= 0.6 ? '60-79' : ratio >= 0.4 ? '40-59' : '0-39');
