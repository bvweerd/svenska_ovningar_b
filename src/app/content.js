import index from '../../content/index.yaml';
import verbData from '../../content/verbs.yaml';
import { buildCourse } from '../core/content/build.js';
import { practiceEntries as entries } from '../core/content/entries.js';

const files = import.meta.glob('../../content/chapters/*.yaml', { eager: true, import: 'default' });

export const course = buildCourse(index, Object.values(files), verbData.verbs);
export const verbs = verbData.verbs;
export const levels = index.levels ?? [];
/** The chapters that are open (not "coming soon"). */
export const openChapters = () => course.filter((c) => c.available);

/**
 * Takes n random items, of which at most a third from automatically generated vocabulary
 * exercises (generated). Otherwise those dominate the mix and the test as soon as the word
 * lists grow, and the grammar of the chapter hardly gets a turn.
 */
export function balancedSample(entries, n, shuffleFn) {
  const vocab = shuffleFn(entries.filter((e) => e.ex.generated));
  const other = shuffleFn(entries.filter((e) => !e.ex.generated));
  const maxVocab = Math.max(Math.floor(n / 3), n - other.length);
  const pickedVocab = vocab.slice(0, maxVocab);
  return shuffleFn([...other.slice(0, n - pickedVocab.length), ...pickedVocab]).slice(0, n);
}

/** All single items that can be used outside their exercise (see core/content/entries.js). */
export const practiceEntries = (chapters = course) => entries(chapters);
