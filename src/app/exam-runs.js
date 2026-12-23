// Parts of the mock exam in progress, so that you can stop and go on after closing the page. On this device only; the
// result goes to the progress (saveExam), which is exported and synchronised.
//   { "<exam>/<part>": { timed, used, answers, plays, read?, doneAt?, expired? } }
//   used: time in ms with the page open; plays: how often a sound was heard; read: the listening text was shown
import { STORAGE_PREFIX } from '../config.js';
import { readJson, writeJson } from '../platform/storage.js';

const KEY = `${STORAGE_PREFIX}:exam:v1`;

const all = () => {
  const v = readJson(KEY, {});
  return typeof v === 'object' && !Array.isArray(v) ? v : {};
};

export function getRun(key) {
  const run = Object.hasOwn(all(), key) ? all()[key] : null;
  return run && typeof run === 'object' ? { timed: false, used: 0, answers: {}, plays: {}, ...run } : null;
}
/** Save (or with null: forget) a part in progress. false if the browser cannot save. */
export function setRun(key, run) {
  const { [key]: _, ...rest } = all();
  return writeJson(KEY, run ? { ...rest, [key]: run } : rest);
}
export const clearRuns = () => writeJson(KEY, null);
