// The progress of the running app: reading, changing with a pure function, and telling whoever wants to
// know that something changed (subscribe). Storage goes through platform/storage.js.
//
// get() returns the state in memory. The storage is only read again if another browser tab changed it
// (storage event, see storage.watch); if the storage cannot report that (tests), it is read every time,
// but the JSON is only parsed if the text differs. If saving fails (private window, storage full), the
// progress stays in memory.
import { normalize, fromV1, VERSION } from '../core/progress/schema.js';

/**
 * @param storage  { read(key), write(key, value), remove(key), watch?(key, fn) }  (platform/storage.js)
 * @param key      storage key of the current version
 * @param oldKey   key of version 1 (converted once; removed when the result is saved)
 */
export function createStore({ storage, key, oldKey }) {
  // The last known state, and the text in the storage that goes with it (so that get() need not parse
  // again). If saving fails, the old text goes with the newer state in memory; if another browser tab
  // changes the storage, that one applies again.
  let state = normalize({});
  let cachedRaw = null;
  let triedV1 = false;
  const listeners = new Set();
  // fresh: the state in memory is up to date and nobody else has written.
  let fresh = false;
  const watching = storage.watch?.(key, () => { fresh = false; }) === true;

  function persist(next) {
    state = next;
    fresh = watching;
    const raw = JSON.stringify(next);
    const saved = storage.write(key, raw);
    cachedRaw = saved ? raw : storage.read(key);
    return saved;
  }

  /** Once per store: if saving fails, the converted state stays in memory and the old text in the storage. */
  function migrateV1() {
    if (!oldKey || triedV1) return;
    triedV1 = true;
    const old = JSON.parse(storage.read(oldKey) ?? 'null');
    if (old && persist(fromV1(old))) storage.remove(oldKey);
  }

  function get() {
    if (fresh) return state;
    try {
      const raw = storage.read(key);
      if (raw && raw === cachedRaw) {
        fresh = watching;
        return state;
      }
      if (raw) {
        const s = JSON.parse(raw);
        if (s?.v === VERSION) {
          cachedRaw = raw;
          state = normalize(s);
          fresh = watching;
          return state;
        }
      }
      migrateV1();
      fresh = watching;
      return state;
    } catch {
      return state;
    }
  }

  /**
   * Save a new state and report it. reason: 'local' (answer, setting), 'sync', 'import' or 'reset'.
   */
  function set(next, reason = 'local') {
    const prev = state;
    persist(next);
    for (const fn of listeners) fn(next, { reason, prev });
    return next;
  }

  return {
    get,
    set,
    /** fn(state) → new state (pure function from core/progress). */
    update: (fn, reason) => set(fn(get()), reason),
    /** fn(state, { reason, prev }); returns a function to unsubscribe. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
