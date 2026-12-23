// The learner's own texts (free writing): kept on this device while typing, so that leaving the page or a reload
// loses nothing. Apart from the progress: a text is not synchronised and not part of the export.
//   { "<chapter>/<item id>": { text, at } }
import { STORAGE_PREFIX } from '../config.js';
import { readJson, writeJson } from '../platform/storage.js';

const KEY = `${STORAGE_PREFIX}:texts:v1`;

const all = () => {
  const v = readJson(KEY, {});
  return typeof v === 'object' && !Array.isArray(v) ? v : {};
};

/** The saved text of a writing task, or null. → { text, at } */
export function savedText(key) {
  const t = Object.hasOwn(all(), key) ? all()[key] : null;
  return typeof t?.text === 'string' ? t : null;
}

/** Save a text; an empty one is forgotten. false if the browser cannot save. */
export function saveText(key, text, now = Date.now()) {
  const { [key]: _, ...rest } = all();
  return writeJson(KEY, text.trim() ? { ...rest, [key]: { text, at: now } } : rest);
}

export const clearTexts = () => writeJson(KEY, null);
