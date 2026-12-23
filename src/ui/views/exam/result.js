// The result of a part of the mock exam: score per section, what to practise, and the lists for writing and speaking.
import { h } from '../../dom.js';
import { chapterByNo, findTopic, plural, progressBar, splitTheme } from '../../shared.js';
import { advice, sectionScores } from '../../../core/exam/exam.js';

export const NOT_OFFICIAL = 'Dit is geen officieel examen. De uitslag voorspelt niet wat je op een echt examen haalt.';

const dateText = (at) => new Date(at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });

/** Line for the overview: the last result in words. */
export function resultLine(part, result) {
  const how = `${result.timed ? 'met tijd' : 'zonder tijd'}, ${dateText(result.at)}`;
  if (result.total) return `${result.score} van ${result.total} punten (${how})`;
  return `${part.skill === 'write' ? `${plural(result.words ?? 0, 'woord', 'woorden')}, ` : ''}${result.checks?.length ?? 0} van ${result.of} punten op je lijst afgevinkt (${how})`;
}

/** The exercise of a chapter that trains this skill: its first reading or listening exercise. */
function exerciseFor(ch, skill) {
  return ch.exercises.find((ex) => ex.text && !!ex.listen === (skill === 'listen'));
}

function chapterLink(no, skill) {
  const ch = chapterByNo(no);
  if (!ch?.available) return null;
  const ex = ['read', 'listen'].includes(skill) ? exerciseFor(ch, skill) : null;
  const name = `Hoofdstuk ${ch.chapter}, ${splitTheme(ch.theme).name}`;
  return h('a', { href: `#/k/${ch.chapter}${ex ? `/o/${ex.id}` : ''}` }, ex ? `${name}: ${ex.title}` : name);
}

const adviceBox = (intro, links) => h('div', { class: 'exam-advice' }, h('h3', {}, 'Oefen verder'), h('p', {}, intro), h('ul', {}, links.map((l) => h('li', {}, l))));

/** Score, table per section and advice for a part that the app scores. */
export function scoredResult(part, sections, result) {
  const wrong = result.wrong ?? [];
  const { topics, chapters } = advice(sections, wrong);
  const count = (n) => h('span', { class: 'muted' }, ` (${plural(n, 'fout', 'fouten')})`);
  const links = part.skill === 'language'
    ? topics.map(({ topic, n }) => { const t = findTopic(topic); return t ? [h('a', { href: t.href }, t.card.title), count(n)] : null; })
    : chapters.slice(0, 4).map(({ chapter, n }) => { const l = chapterLink(chapter, part.skill); return l ? [l, count(n)] : null; });
  return [
    progressBar(result.score, result.total, `${result.score} van ${result.total} punten`),
    h('div', { class: 'table-wrap' }, h('table', { class: 'report' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Deel'), h('th', { scope: 'col' }, 'Punten'))),
      h('tbody', {}, sectionScores(sections, wrong).map((s) => h('tr', { class: s.score / s.total < 0.6 ? 'weak' : '' },
        h('td', { lang: 'sv' }, s.title), h('td', {}, `${s.score} van ${s.total}`)))))),
    result.read ? h('p', {}, 'Je hebt de tekst van een of meer fragmenten gelezen. Deze score zegt dus minder over je luisteren.') : null,
    part.b2 ? h('p', { class: 'muted' }, `Ter vergelijking: bij Swedex B2C1 heb je voor B2 ${part.b2} van de 35 punten nodig en voor C1 ${part.c1}. Onze vragen zijn niet op dat examen afgestemd, dus dezelfde score betekent niet hetzelfde.`) : null,
    links.length
      ? adviceBox(part.skill === 'language' ? 'Lees de uitleg bij wat fout ging:' : 'Je fouten zaten bij teksten die passen bij deze hoofdstukken:', links.filter(Boolean))
      : h('p', {}, 'Alles goed. Knap gedaan!'),
  ];
}

/** List to assess your own text or speech with. onChange(ids) saves the ticks. */
export function selfCheck(part, list, content, checked, onChange) {
  const on = new Set(checked);
  const count = h('p', { role: 'status', class: 'muted' });
  const draw = () => { count.textContent = `${on.size} van ${list.length} afgevinkt.`; };
  draw();
  return [
    h('fieldset', { class: 'exam-check' },
      h('legend', {}, part.skill === 'write' ? 'Beoordeel je tekst' : 'Beoordeel jezelf'),
      h('p', { class: 'muted' }, 'Vink aan wat klopt. Wees streng: dit is jouw oordeel, de app geeft geen cijfer.'),
      list.map(({ id, text }) => h('label', { class: 'option' },
        h('input', { type: 'checkbox', value: id, checked: on.has(id), onchange: (e) => {
          if (e.target.checked) on.add(id); else on.delete(id);
          draw();
          onChange(list.map((c) => c.id).filter((c) => on.has(c)));
        } }), h('span', {}, text)))),
    count,
    adviceBox('Wat je niet kon aanvinken, oefen je met de schrijfopdrachten en de uitleg van deze hoofdstukken:', content.chapters.map((c) => chapterLink(c)).filter(Boolean)),
  ];
}
