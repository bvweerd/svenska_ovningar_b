// Synchronization of progress between devices through the Cloudflare Worker (worker/src/sync.js).
//
// A sync code (16 characters, no account) links devices. The code is in the browser storage under a key that
// both sites share (same domain): linking once works for the A1–A2 and the B1–B2 site.
// Each site does keep its own progress. Merging happens here, with mergeStates (core/progress/merge.js).
import { SYNC_URL, STORAGE_PREFIX } from '../config.js';
import { hashItem } from '../core/hash.js';
import { read, write, readJson, writeJson } from './storage.js';

// The progress itself: main.js passes in how to read and merge it (bindProgress).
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


/** Code as someone types it → 16 characters, or null. Spaces, hyphens, capitals and o/i/l are allowed. */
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

/** Link for another device: opens the site and asks whether that device wants to join. */
export function linkFor(code, base = location.href.split('#')[0]) {
  return `${base}#/koppel/${formatCode(code)}`;
}

// ---------- The code as a password ----------
// If someone clears the site data, the code is gone (it is in the browser storage). A password stays, and
// the browser's password synchronization takes it along to other devices. Chrome and Edge have an API for
// that (PasswordCredential): the site itself asks to save it and gets the code back with one tap. Other
// browsers offer to save it when you submit the form on the progress page.

/** Fixed user name: one password for both sites (same domain, same code). */
export const PASSWORD_USER = 'Svenska övningar';

export const passwordApi = () => typeof window !== 'undefined' && 'PasswordCredential' in window && !!navigator.credentials?.store;

/** Chrome/Edge: ask the browser to save the code as a password. → whether it could be asked. */
export async function storeCodeAsPassword(code) {
  if (!passwordApi()) return false;
  try {
    await navigator.credentials.store(new window.PasswordCredential({ id: PASSWORD_USER, name: PASSWORD_USER, password: formatCode(code) }));
    return true;
  } catch {
    return false;
  }
}

/** Chrome/Edge: the saved code (the browser first asks for permission), or null. */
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
 * Sending gzipped is possible if the browser can do it (CompressionStream) and the Worker says so (gzip: true
 * in its answer; an older Worker does not say that). This makes the progress ±5× smaller: less traffic and well
 * below the limit per site, even when everything is done.
 */
async function requestBody(text, workerGzip) {
  if (!workerGzip || typeof CompressionStream !== 'function') return { body: text, type: 'application/json', size: text.length };
  const zipped = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  return { body: zipped, type: 'application/gzip', size: zipped.length };
}

/**
 * Fetches the progress of other devices, merges it and sends the result back.
 * @param opts.onlyIfChanged  do nothing if nothing changed here since the last time (when leaving)
 * @returns { changed } changed = something was added here; or null if synchronization is not switched on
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
      // Still send when leaving (keepalive), but that may be at most 64 kB.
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
    remote = answer; // someone else was first: merge again
  }
  throw new Error('steeds een conflict');
}

/** When returning to the app, fetch at most this often (10 minutes). */
const RESYNC_MS = 10 * 60 * 1000;

/**
 * Synchronizes automatically, sparing traffic to the database: on opening, on leaving (browser tab or
 * app in the background; only if something changed here), on coming back online, and on returning
 * at most once per RESYNC_MS. Not at every page change: what you practise goes along when you leave.
 * @param onChange  called when progress from another device was added (optional;
 *                  the app itself listens to the progress, see main.js)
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
