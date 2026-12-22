// Anonymous statistics with GoatCounter: page visits and events (such as right/wrong per item).
// No cookies and no personal data. Visitors can switch it off on the "Instellingen" (settings) page.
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
    /* measuring must never break the site */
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

/** Page visit. path without # and without query, for example "/k/1/o/presens-invullen". */
export function trackPage(path, title) {
  push({ path: `${PATH_PREFIX}${pagePath(path)}`, title });
}

/** What GoatCounter gets to see of a path: never a link code (#/koppel/<code>). */
export const pagePath = (path) => path.replace(/^\/koppel\/.*/, '/koppel');

/** Event, for example "vraag/1/presens-invullen/3/fout". */
export function trackEvent(path, title) {
  push({ path: `${PATH_PREFIX}/${path}`, title, event: true });
}

/**
 * Once per browser, so that the dashboard shows how many different browsers use the site, without
 * storing or sending an id: nieuw/<yyyy-mm> for a new browser, nieuw/al-bezig for a browser that
 * already used the site before this was counted.
 * Only if it can be remembered, otherwise every visit would count as new. Returns the path sent, or null.
 */
export function trackFirstVisit(alreadyUsed, now = new Date()) {
  if (!active() || read(COUNTED_KEY) || !write(COUNTED_KEY, '1')) return null;
  const path = alreadyUsed ? 'nieuw/al-bezig' : `nieuw/${now.toISOString().slice(0, 7)}`;
  trackEvent(path);
  return path;
}

/**
 * An event at most once per day per browser (and per site: both sites share the browser storage), for counts
 * "per learner per day" without an id. Only if it can be remembered. Returns the path sent, or null.
 */
export function trackDaily(name, path, now = new Date()) {
  const key = `svensk-ovningar:analytics-daily${PATH_PREFIX}:${name}`;
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (!active() || read(key) === day || !write(key, day)) return null;
  trackEvent(path);
  return path;
}

// Table: the first column ("prata, köpa, …"), otherwise it would only say "table" (issue #39).
const tableSummary = (item) => {
  const firsts = item.rows?.map((row) => row[0]).filter((c) => typeof c === 'string');
  return firsts?.length ? firsts.join(', ') : undefined;
};

/** Short description of an item for the dashboard. */
export function itemSummary(item) {
  const raw = item.prompt ?? item.text ?? item.statement ?? item.sentence ?? item.time ?? item.steps?.[0]?.prompt ?? item.steps?.[0]?.text ?? tableSummary(item) ?? item.type;
  const s = String(raw).replace(/\*\*|\*|___/g, '…').replace(/\s+/g, ' ').trim();
  return s.length > 70 ? `${s.slice(0, 67)}…` : s;
}

export const STATUS_LABEL = { good: 'goed', wrong: 'fout', revealed: 'bekeken', free: 'geschreven' };

export const scoreBucket = (ratio) => (ratio >= 0.8 ? '80-100' : ratio >= 0.6 ? '60-79' : ratio >= 0.4 ? '40-59' : '0-39');
