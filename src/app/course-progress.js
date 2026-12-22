// What is done in a chapter and where you continue (chapter, exercise, start).
import { course, openChapters } from './content.js';
import { trackEvent } from '../platform/analytics.js';
import { newCanDo, openItems, progressStore, weakItems, getLast, runState } from './progress.js';
import * as rec from '../core/progress/record.js';

/** Open mistakes from all open chapters (without items that go with a reading text). */
export const openMistakes = () => openChapters().flatMap((c) =>
  weakItems(c).filter(({ ex }) => !ex.text).map((w) => ({ ...w, chapter: c })));

/**
 * "Continue where you were": the page opened last, but if that points to an exercise that is already done
 * (and not halfway), then the next one that is not done yet. → { href, title } or null
 */
export function continueTarget() {
  const last = getLast();
  const m = /^#\/k\/(\d+)\/o\/([^?]+)/.exec(last?.href ?? '');
  if (!m) return last;
  const ch = course.find((c) => c.chapter === Number(m[1]) && c.available);
  const ex = ch?.exercises.find((e) => e.id === m[2]);
  if (!ex) return last;
  const run = runState(ch.chapter, ex);
  const busy = run.started && run.done.size > 0 && run.done.size < run.total;
  if (busy || !exerciseDone(ch, ex)) return last;
  const to = onwardFrom(ch, ex);
  if (to.ex) return { href: `#/k/${ch.chapter}/o/${to.ex.id}`, title: `${ch.title} · ${to.ex.title}` };
  if (to.chapter) return { href: `#/k/${to.chapter.chapter}`, title: to.chapter.title };
  return { href: `#/k/${ch.chapter}`, title: ch.title };
}

/** Is an exercise done? (see core/progress/record.js) */
export const exerciseDone = (ch, ex) => rec.exerciseDone(progressStore.get(), ch, ex);
export const chapterDone = (c) => rec.chapterDone(progressStore.get(), c);

/** Where to go after this exercise: the next one that is not done yet (after that, search on from the start of the chapter). */
export function onwardFrom(ch, ex) {
  const pos = ch.exercises.indexOf(ex);
  const after = ch.exercises.slice(pos + 1).find((e) => !exerciseDone(ch, e));
  if (after) return { ex: after, label: `Volgende: ${after.title}` };
  const before = ch.exercises.slice(0, pos).find((e) => !exerciseDone(ch, e));
  if (before) return { ex: before, label: `Nog niet gedaan: ${before.title}` };
  // Everything completed: then the exercises with items that are still open.
  const open = [...ch.exercises.slice(pos + 1), ...ch.exercises.slice(0, pos)].find((e) => openItems(ch.chapter, e).length);
  if (open) return { ex: open, label: `Nog open: ${open.title}` };
  // Chapter done: the next chapter that is not done yet (after that an earlier chapter).
  const open2 = course.filter((c) => c.available && c !== ch && !chapterDone(c));
  return { chapter: open2.find((c) => c.chapter > ch.chapter) ?? open2[0] ?? null };
}

/** Can-do goals reached but not announced yet: count them (once) and return them. */
export function claimCanDo(ch) {
  const fresh = newCanDo(ch);
  for (const f of fresh) trackEvent(`kandoen/${ch.chapter}/${f.nr}/behaald`, `H${ch.chapter} · ${f.text}`);
  return fresh;
}
