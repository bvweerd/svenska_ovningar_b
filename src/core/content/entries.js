// Single items that can be used outside their exercise (no reading texts or writing tasks):
// for the daily review, mix, tests and badges. Pure.
import { isGradable } from '../items/index.js';

// Build once per chapter: the content does not change while the app runs.
const perChapter = new WeakMap();

function chapterEntries(chapter) {
  if (!perChapter.has(chapter)) {
    perChapter.set(chapter, chapter.exercises
      .filter((ex) => !ex.text)
      .flatMap((ex) => ex.items.map((item, idx) => ({ chapter, ex, idx, item })).filter(({ item }) => isGradable(item))));
  }
  return perChapter.get(chapter);
}

/** [{ chapter, ex, idx, item }] of the open chapters. */
export const practiceEntries = (chapters) => chapters.filter((c) => c.available).flatMap(chapterEntries);
