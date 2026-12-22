// Synchronisatie van voortgang tussen apparaten via de Cloudflare Worker (worker/src/sync.js).
//
// Een synccode (16 tekens, geen account) koppelt apparaten. De code staat in de opslag van de browser onder een
// sleutel die beide sites delen (zelfde domein): één keer koppelen geldt voor de A1–A2- én de B1–B2-site.
// Elke site bewaart wel zijn eigen voortgang. Samenvoegen gebeurt hier, met mergeStates (core/progress/merge.js).
import { SYNC_URL, STORAGE_PREFIX } from '../config.js';
import { hashItem } from '../core/hash.js';
import { read, write, readJson, writeJson } from './storage.js';

// De voortgang zelf: main.js geeft mee hoe je hem leest en samenvoegt (bindProgress).
let progress = { snapshot: () => ({}), merge: () => false };
export function bindProgress(snapshot, merge) {
  progress = { snapshot, merge };
}
const progressSnapshot = () => progress.snapshot();
const mergeProgress = (data) => progress.merge(data);

const CODE_KEY = 'svensk-ovningar:sync-code';
const META_KEY = `${STORAGE_PREFIX}:sync`;
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

export const syncConfigured = () => !!SYNC_URL;


/** Code zoals iemand hem intypt → 16 tekens, of null. Spaties, streepjes, hoofdletters en o/i/l mogen. */
export function normalizeCode(input) {
  const c = String(input ?? '').toLowerCase().replace(/[\s-]/g, '').replace(/o/g, '0').replace(/[il]/g, '1');
  return /^[0-9abcdefghjkmnpqrstvwxyz]{16}$/.test(c) ? c : null;
}

export const formatCode = (c) => c.match(/.{4}/g).join('-');

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => ALPHABET[b % 32]).join('');
}

export const getCode = () => normalizeCode(read(CODE_KEY));

export function setCode(code) {
  write(CODE_KEY, code);
  write(META_KEY, null);
}

export function forgetCode() {
  setCode(null);
}

function meta() {
  return readJson(META_KEY, {});
}

export const lastSync = () => meta().at ?? null;

/** Koppellink voor een ander apparaat: opent de site en vraagt of dat apparaat mee wil doen. */
export function linkFor(code, base = location.href.split('#')[0]) {
  return `${base}#/koppel/${formatCode(code)}`;
}

// ---------- De code als wachtwoord ----------
// Wist iemand de sitegegevens, dan is de code weg (hij staat in de opslag van de browser). Een wachtwoord blijft
// staan, en gaat met de wachtwoordsynchronisatie van de browser mee naar andere apparaten. Chrome en Edge
// hebben daarvoor een API (PasswordCredential): de site vraagt zelf om op te slaan en haalt de code met één
// tik terug. Andere browsers bieden opslaan aan als je het formulier op de pagina Voortgang verstuurt.

/** Vaste gebruikersnaam: één wachtwoord voor beide sites (zelfde domein, zelfde code). */
export const PASSWORD_USER = 'Svenska övningar';

export const passwordApi = () => typeof window !== 'undefined' && 'PasswordCredential' in window && !!navigator.credentials?.store;

/** Chrome/Edge: vraag de browser de code als wachtwoord op te slaan. → of het gevraagd kon worden. */
export async function storeCodeAsPassword(code) {
  if (!passwordApi()) return false;
  try {
    await navigator.credentials.store(new window.PasswordCredential({ id: PASSWORD_USER, name: PASSWORD_USER, password: formatCode(code) }));
    return true;
  } catch {
    return false;
  }
}

/** Chrome/Edge: de opgeslagen code (de browser vraagt eerst of het mag), of null. */
export async function codeFromPassword() {
  if (!passwordApi()) return null;
  try {
    const cred = await navigator.credentials.get({ password: true, mediation: 'optional' });
    return cred?.type === 'password' ? normalizeCode(cred.password) : null;
  } catch {
    return null;
  }
}

const url = (code, extra = '') => `${SYNC_URL.replace(/\/?$/, '/')}sync/${code}?site=${encodeURIComponent(STORAGE_PREFIX)}${extra}`;

let running = null;

/**
 * Gezipt versturen kan als de browser het kan (CompressionStream) en de Worker het aangeeft (gzip: true in
 * zijn antwoord; een oudere Worker zegt dat niet). De voortgang wordt zo ±5× kleiner: minder verkeer en ruim
 * onder de grens per site, ook als alles af is.
 */
async function requestBody(text, workerGzip) {
  if (!workerGzip || typeof CompressionStream !== 'function') return { body: text, type: 'application/json', size: text.length };
  const zipped = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  return { body: zipped, type: 'application/gzip', size: zipped.length };
}

/**
 * Haalt de voortgang van andere apparaten op, voegt samen en stuurt het resultaat terug.
 * @param opts.onlyIfChanged  niets doen als hier niets veranderd is sinds de vorige keer (bij weggaan)
 * @returns { changed } changed = er is hier iets bijgekomen; of null als synchroniseren niet aan staat
 */
export function syncNow(opts = {}) {
  const code = getCode();
  if (running?.code === code) return running.promise;
  // Another code was set while a sync is running: that sync stops by itself (see doSync), then this one starts.
  const before = running?.promise.catch(() => {}) ?? null;
  const mine = { code };
  mine.promise = (before ? before.then(() => doSync(opts)) : doSync(opts)).finally(() => {
    if (running === mine) running = null;
  });
  running = mine;
  return mine.promise;
}

/** Give up on a server that does not answer; otherwise every later sync would wait for it. */
const TIMEOUT_MS = 30000;
const timeout = () => globalThis.AbortSignal?.timeout?.(TIMEOUT_MS);

async function doSync({ onlyIfChanged = false, fetchImpl = globalThis.fetch } = {}) {
  const code = getCode();
  if (!syncConfigured() || !code) return null;
  const m = meta();
  if (onlyIfChanged && m.rev && hashItem(progressSnapshot()) === m.hash) return { changed: false };

  let res = await fetchImpl(url(code, m.rev ? `&since=${m.rev}` : ''), { cache: 'no-store', signal: timeout() });
  let remote = await res.json();
  // Unlinked, or linked with another code in the meantime: leave that code's data and administration alone.
  const replaced = () => getCode() !== code;
  if (replaced()) return { changed: false };
  if (!res.ok) throw new Error(remote?.error ?? `HTTP ${res.status}`);
  let changed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (remote.data) changed = mergeProgress(remote.data) || changed;
    const merged = progressSnapshot();
    const hash = hashItem(merged);
    const remoteHash = remote.data ? hashItem(remote.data) : remote.rev === m.rev ? m.hash : null;
    if (remote.rev && hash === remoteHash) {
      writeJson(META_KEY, { rev: remote.rev, hash, at: Date.now() });
      return { changed };
    }
    const { body, type, size } = await requestBody(JSON.stringify({ rev: remote.rev, data: merged }), remote.gzip === true);
    res = await fetchImpl(url(code), {
      method: 'PUT',
      headers: { 'Content-Type': type },
      body,
      // Ook bij weggaan nog versturen (keepalive), maar dat mag hooguit 64 kB zijn.
      keepalive: size < 60000,
      signal: timeout(),
    });
    const answer = await res.json();
    if (replaced()) return { changed };
    if (res.ok) {
      writeJson(META_KEY, { rev: answer.rev, hash, at: Date.now() });
      return { changed };
    }
    if (res.status !== 409) throw new Error(answer?.error ?? `HTTP ${res.status}`);
    remote = answer; // iemand anders was eerder: opnieuw samenvoegen
  }
  throw new Error('steeds een conflict');
}

/** Bij terugkomen in de app hooguit zo vaak ophalen (10 minuten). */
const RESYNC_MS = 10 * 60 * 1000;

/**
 * Synchroniseert vanzelf, zuinig met verkeer naar de database: bij het openen, bij weggaan (tabblad of
 * app op de achtergrond; alleen als er hier iets veranderd is), bij weer online komen, en bij terugkomen
 * hooguit eens per RESYNC_MS. Niet bij elke paginawissel: wat je oefent, gaat mee bij weggaan.
 * @param onChange  wordt aangeroepen als er voortgang van een ander apparaat is bijgekomen (optioneel;
 *                  de app luistert zelf naar de voortgang, zie main.js)
 */
export function initSync(onChange = () => {}) {
  if (!syncConfigured()) return;
  const run = (opts) => syncNow(opts).then((r) => { if (r?.changed) onChange(); }).catch(() => { /* offline: later opnieuw */ });
  run();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') run({ onlyIfChanged: true });
    else if (Date.now() - (lastSync() ?? 0) > RESYNC_MS) run();
  });
  window.addEventListener('online', () => run());
}
