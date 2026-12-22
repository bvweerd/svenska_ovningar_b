// The only place that touches localStorage. In a private window, with full storage or without
// permission the browser throws errors; those are caught here: reading then returns null,
// writing does nothing (the caller then only keeps the value in memory).
// localStorage is looked up again at every call, so that tests can replace it.

const ls = () => globalThis.localStorage;

/** Value as text, or null. */
export function read(key) {
  try {
    return ls()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

let failed = false;

/** Writes text; null or undefined removes the key. true if it worked. */
export function write(key, value) {
  try {
    if (value === null || value === undefined) ls().removeItem(key);
    else ls().setItem(key, value);
    return true;
  } catch {
    failed = true;
    return false;
  }
}

/** Has saving ever failed (storage full, private window)? Then progress only stays in memory. */
export const writeFailed = () => failed;

export const remove = (key) => write(key, null);

/**
 * fn() when another browser tab changes this key (the storage event of the browser).
 * Returns false if that is not possible (no browser, for example in tests): then read again every time.
 */
export function watch(key, fn) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return false;
  window.addEventListener('storage', (e) => {
    if (e.key === key || e.key === null) fn();
  });
  return true;
}

/** JSON value, or fallback if there is nothing (valid). */
export function readJson(key, fallback = null) {
  const raw = read(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) ?? fallback;
  } catch {
    return fallback;
  }
}

export const writeJson = (key, value) => write(key, value === null || value === undefined ? null : JSON.stringify(value));
