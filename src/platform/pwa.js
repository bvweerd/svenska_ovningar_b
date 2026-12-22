// The site as an app: service worker (offline, updates), installing and persistent storage.
// The manifest and sw.js are made during the build by scripts/pwa.mjs.

let installPrompt = null;
// True: the user clicked "Bijwerken" (update) on this page, so it must reload after the switch.
let updateRequested = false;
// Whoever offers a new version (ui/components/pwa.js); gets the waiting service worker.
let onUpdate = () => {};
// Whoever wants to know whether "Installeren" is possible (the About page, the advice on the start page).
const installListeners = new Set();
const onInstallChange = () => installListeners.forEach((fn) => fn());

/** Can the browser show the installation dialog itself (Chrome, Edge)? */
export const canPromptInstall = () => !!installPrompt;
/** fn is called when that changes; returns a function to unsubscribe. */
export function watchInstall(fn) {
  installListeners.add(fn);
  return () => installListeners.delete(fn);
}
/** Shows the browser's installation dialog; true if the user installed the app. */
export async function promptInstall() {
  if (!installPrompt) return false;
  const p = installPrompt;
  installPrompt = null;
  p.prompt();
  const choice = await p.userChoice.catch(() => null);
  onInstallChange();
  return choice?.outcome === 'accepted';
}

export function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** @param opts.onUpdate(worker)  a new version is ready (show a message, then call applyUpdate) */
export function initPwa({ onUpdate: notify } = {}) {
  if (notify) onUpdate = notify;
  // Chrome and Edge: our own "Installeren" button on the About page.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    onInstallChange();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    onInstallChange();
  });
  persistStorage();
  // If the theme follows the system, the colour of the status bar changes along with it.
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', syncThemeColor);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) registerWorker();
}

// Ask the browser not to clear the progress when space is low. In the app and in Chrome/Edge this
// happens without asking the user; in Firefox in the browser it would show a prompt.
function persistStorage() {
  const s = navigator.storage;
  if (!s?.persist || !(isStandalone() || navigator.userAgentData)) return;
  s.persisted().then((ok) => ok || s.persist()).catch(() => {});
}

async function registerWorker() {
  const sw = navigator.serviceWorker;
  let reloading = false;
  // Only reload if this page asked for the update. Not at the first installation, and not if another
  // browser tab updates: there may still be a half-typed answer here. Such a tab keeps the old code (which
  // is already fully loaded) until you click "Bijwerken" there yourself.
  sw.addEventListener('controllerchange', () => {
    if (!updateRequested || reloading) return;
    reloading = true;
    location.reload();
  });
  let reg;
  try {
    reg = await sw.register('./sw.js');
  } catch {
    return;
  }
  if (!reg) return;
  const offer = (worker) => onUpdate(worker);
  if (reg.waiting && sw.controller) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && sw.controller) offer(worker);
    });
  });
  // An installed app often stays open for a long time: when the user returns, check now and then for a new version.
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 30 * 60 * 1000) return;
    lastCheck = Date.now();
    reg.update().catch(() => {});
  });
}

/** Switches to the new version; the page reloads after that. */
export function applyUpdate(worker) {
  updateRequested = true;
  // Already activated from another browser tab: then there is no switch left to wait for.
  if (worker.state === 'activated' || worker.state === 'redundant') location.reload();
  else worker.postMessage('skipWaiting');
}

/** Colour of the status bar (Android) and title bar (app on the computer): same as the top bar, also in the dark theme. */
export function syncThemeColor() {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
  if (!color) return;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.removeAttribute('media');
    meta.content = color;
  }
}
