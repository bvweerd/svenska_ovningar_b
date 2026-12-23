// Pointer to the mock exams and the official practice exams, at the last chapter of a level and at a final review.
import { h } from '../dom.js';
import { exams, examFormat } from '../../app/exam.js';

/** @param at { chapter } or { exercise } → element, or null if this is not a place for it (or this site has no exams). */
export function examNotice({ chapter, exercise }) {
  const at = examFormat?.notice;
  if (!exams.length || !(at.chapters.includes(chapter) || at.exercises.includes(exercise))) return null;
  return h('aside', { class: 'notice exam-notice', 'aria-label': 'Proefexamen' },
    h('p', {}, h('strong', {}, 'Klaar voor een examen? '), 'Maak een van onze proefexamens, of kijk welke officiële voorbeeldexamens er zijn.'),
    h('div', { class: 'actions' }, h('a', { class: 'btn ghost small', href: '#/oefenen/proefexamen' }, 'Naar de proefexamens')));
}
