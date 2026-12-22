// Shared by the practice forms (review, verbs, flashcards, test, quick rounds).
import { h } from '../../dom.js';
import { practiceEntries } from '../../../app/content.js';
import { plural } from '../../shared.js';
import { dueItems, reviewLeft, streak } from '../../../app/progress.js';

export { openChapters as available } from '../../../app/content.js';
export { plural };

/** Review questions for today: what is due, at most up to the daily goal. */
export function dueCount() {
  return reviewLeft(dueItems(practiceEntries()).length);
}

export function streakText() {
  const s = streak();
  if (!s.days) return 'Oefen vandaag en begin een reeks.';
  const base = `${plural(s.days, 'dag', 'dagen')} op rij geoefend`;
  return s.today ? `${base}. Goed bezig!` : `${base}. Oefen vandaag om je reeks vast te houden.`;
}

/** Chapter buttons with number and name, grouped per level. */
export function chapterChips(chapters, href, extra = () => null) {
  const groups = new Map();
  for (const c of chapters) {
    const key = c.level ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  return h('div', { class: 'chip-groups' }, [...groups].map(([level, list]) =>
    h('div', { class: 'chip-group' },
      level ? h('span', { class: 'chip-group-label' }, level) : null,
      h('div', { class: 'chip-links' }, list.map((c) =>
        h('a', { class: 'chip-link named', href: href(c) },
          h('span', { class: 'sr-only' }, 'Hoofdstuk '),
          h('span', { class: 'chip-no' }, String(c.chapter)), ' ',
          h('span', {}, c.theme.split(' · ')[0]),
          extra(c)))))));
}
