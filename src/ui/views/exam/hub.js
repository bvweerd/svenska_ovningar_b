// The mock exams of this site and the official practice exams, and the overview of one mock exam.
import { h } from '../../dom.js';
import { crumbs, plural } from '../../shared.js';
import { exams, examFormat, levelNames } from '../../../app/exam.js';
import { getRun } from '../../../app/exam-runs.js';
import { getExam } from '../../../app/progress.js';
import { isAnswered, itemsOf, timeLeft } from '../../../core/exam/exam.js';
import { NOT_OFFICIAL, resultLine } from './result.js';

export const HUB = '#/oefenen/proefexamen';
export const trail = (...rest) => crumbs({ label: 'Start', href: '#/' }, { label: 'Oefenen', href: '#/oefenen' }, ...rest);

const doneParts = (exam) => exam.format.parts.filter((p) => getExam(`${exam.id}/${p.id}`)).length;

function examCard(exam) {
  const n = doneParts(exam);
  const { parts } = exam.format;
  return h('a', { class: 'tool-card', href: `${HUB}/${exam.id}` },
    h('span', { class: 'tool-title' }, exam.title),
    h('span', { class: 'tool-text' }, n ? `${n} van ${parts.length} onderdelen gemaakt.` : `${parts.length} onderdelen. Nog niet gemaakt.`));
}

export function viewExamHub() {
  if (!exams.length) return null;
  document.title = 'Proefexamens · Svenska övningar';
  const checked = new Date(examFormat.checked).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
  return h('div', {},
    trail({ label: 'Proefexamens' }),
    h('header', { class: 'page-head' },
      h('h1', {}, 'Proefexamens'),
      h('p', { class: 'lead' }, `Oefen een heel examen op ${levelNames()}, en vind de officiële voorbeeldexamens.`)),
    h('section', { class: 'block' },
      h('h2', {}, 'Onze proefexamens'),
      h('p', {}, 'Zelf geschreven: lezen, luisteren en schrijven, met een extra onderdeel grammatica. Spreken zit er niet in. Je maakt elk onderdeel apart, met of zonder tijd.'),
      h('p', { class: 'muted' }, NOT_OFFICIAL),
      examFormat.levels.map((level) => [
        h('h3', {}, `Niveau ${level.name}`),
        h('p', {}, level.intro),
        h('div', { class: 'tools' }, exams.filter((exam) => exam.format === level).map(examCard)),
      ]),
      examFormat.elsewhere ? h('p', {}, examFormat.elsewhere.text, ' ', h('a', { href: examFormat.elsewhere.url }, examFormat.elsewhere.label), '.') : null),
    h('section', { class: 'block' },
      h('h2', {}, 'Officiële voorbeeldexamens'),
      h('p', {}, 'Van de makers van de examens zelf. De links openen hun eigen site, in het Zweeds of Engels.'),
      h('ul', { class: 'exam-official' }, examFormat.official.map((o) => h('li', { class: 'item' },
        h('h3', {}, h('span', { lang: 'sv' }, o.name), h('span', { class: 'badge mid' }, o.level)),
        h('p', {}, o.text),
        h('p', {}, o.note),
        h('ul', {}, o.links.map((l) => h('li', {}, h('a', { href: l.url, target: '_blank', rel: 'noopener' }, l.label, h('span', { class: 'sr-only' }, ' (nieuw venster)')))))))),
      h('p', { class: 'muted small' }, `Links gecontroleerd op ${checked}.`)));
}

/** How far a part is, in one line. */
function partStatus(exam, part) {
  const key = `${exam.id}/${part.id}`;
  const run = getRun(key);
  const result = getExam(key);
  if (run && !run.doneAt) {
    const items = Array.isArray(exam.parts[part.id]) ? itemsOf(exam.parts[part.id]) : null;
    const n = items?.filter(({ item }) => isAnswered(item, run.answers[item.id])).length;
    const parts = [items ? `${n} van ${items.length} vragen beantwoord` : null,
      run.timed ? `nog ${plural(Math.ceil(timeLeft(run.used, part.minutes) / 60000), 'minuut', 'minuten')}` : 'zonder tijd'].filter(Boolean);
    return { text: `Bezig: ${parts.join(', ')}.`, action: 'Verder' };
  }
  if (result) return { text: `${resultLine(result)}.`, action: run ? 'Bekijk' : 'Open' };
  return { text: 'Nog niet gemaakt.', action: 'Begin' };
}

export function viewExam(exam) {
  document.title = `${exam.title} · Svenska övningar`;
  const compared = exam.format.parts.filter((p) => p.compare).map((part) => ({ part, result: getExam(`${exam.id}/${part.id}`) }));
  const lowest = compared.every((c) => c.result) ? compared.reduce((a, b) => (b.result.score < a.result.score ? b : a)) : null;
  return h('div', {},
    trail({ label: 'Proefexamens', href: HUB }, { label: exam.title }),
    h('header', { class: 'page-head' },
      h('h1', {}, exam.title),
      h('p', { class: 'lead' }, 'Kies een onderdeel. Je kunt stoppen en later verdergaan op dit apparaat: je antwoorden blijven bewaard, en de tijd loopt alleen als de pagina open is.')),
    h('ol', { class: 'exam-parts' }, exam.format.parts.map((part) => {
      const { text, action } = partStatus(exam, part);
      return h('li', { class: 'item' },
        h('div', {},
          h('h2', {}, h('span', { lang: 'sv' }, part.title), h('span', { class: 'muted' }, ` ${part.nl}`)),
          h('p', { class: 'muted' }, `${part.minutes} minuten${part.extra ? ' · extra onderdeel' : ''}`),
          h('p', {}, text)),
        h('a', { class: `btn ${action === 'Begin' || action === 'Verder' ? 'primary' : 'ghost'}`, href: `${HUB}/${exam.id}/${part.id}` }, action, h('span', { class: 'sr-only' }, ` met ${part.title}`)));
    })),
    h('p', {}, exam.format.judged,
      lowest ? ` Van lezen en luisteren is ${lowest.part.nl} nu je laagste: ${lowest.result.score} van ${lowest.result.total} punten.` : ''),
    h('p', { class: 'muted' }, NOT_OFFICIAL),
    h('p', { class: 'exercise-foot' }, h('a', { class: 'btn ghost', href: HUB }, '← Alle proefexamens')));
}
