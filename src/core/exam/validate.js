// Checks the content of the mock exams (tests/exam-content.test.js). Returns a list of error messages.
import { gapRight, itemsOf, pointKeys, splitLine } from './exam.js';
import { displayAnswer } from '../check/normalize.js';

const filled = (s) => typeof s === 'string' && !!s.trim();
const SCORED = ['read', 'listen', 'language'];

function checkItem(item, err) {
  if (!filled(item.explain)) err('explain (uitleg) ontbreekt');
  if (item.type === 'mc') {
    if (!filled(item.prompt)) err('prompt ontbreekt');
    if (!Array.isArray(item.options) || item.options.length < 4 || !item.options.every(filled)) return err('minstens vier opties, geen lege');
    if (new Set(item.options.map((o) => o.toLowerCase())).size !== item.options.length) err('dubbele opties');
    if (!Number.isInteger(item.answer) || !item.options[item.answer]) err('answer wijst niet naar een optie');
  } else if (item.type === 'truefalse') {
    if (!filled(item.statement)) err('statement ontbreekt');
    if (typeof item.answer !== 'boolean') err('answer moet true of false zijn');
  } else if (item.type === 'gap') {
    if (!filled(item.text) || item.text.split('___').length - 1 !== item.gaps?.length) return err('evenveel ___ als gaps nodig');
    item.gaps.forEach((g, i) => {
      if (![].concat(g.answers ?? []).length || ![].concat(g.answers).every(filled)) return err(`gat ${i + 1}: answers ontbreekt`);
      if (!gapRight(displayAnswer(g.answers), g)) err(`gat ${i + 1}: het getoonde antwoord wordt fout gerekend`);
      if (item.gaps.length > 1 && !filled(g.explain)) err(`gat ${i + 1}: explain ontbreekt`);
    });
  } else err(`type „${item.type}” hoort niet in een proefexamen`);
}

/** Right answers evenly over the positions: no position more than one above its fair share (rounded up). */
function checkSpread(sections, err) {
  const mc = itemsOf(sections).map(({ item }) => item).filter((i) => i.type === 'mc' && i.options?.length === 4);
  for (let p = 0; p < 4; p++) {
    const n = mc.filter((i) => i.answer === p).length;
    if (n > Math.ceil(mc.length / 4) + 1 || n < Math.floor(mc.length / 4) - 1) err(`antwoord ${p + 1} is ${n} van ${mc.length} keer goed`);
  }
  const tf = itemsOf(sections).map(({ item }) => item).filter((i) => i.type === 'truefalse');
  const yes = tf.filter((i) => i.answer).length;
  if (Math.abs(yes - tf.length / 2) > 1) err(`${yes} van ${tf.length} stellingen zijn juist`);
}

/**
 * @param format   content/exams/format.yaml
 * @param exams    the versions
 * @param known    { chapters: Set of chapter numbers, topics: Set of grammar card ids }
 */
export function checkExams(format, exams, known) {
  const errors = [];
  if (new Set(exams.map((e) => e.id)).size !== exams.length) errors.push('dubbele examen-id');
  for (const o of format.official) for (const l of o.links) if (!/^https:\/\//.test(l.url) || !filled(l.label)) errors.push(`${o.id}: link klopt niet`);
  for (const exam of exams) {
    const level = format.levels.find((l) => l.id === exam.level);
    if (!level) {
      errors.push(`${exam.id}: onbekend niveau „${exam.level}”`);
      continue;
    }
    const partIds = level.parts.map((p) => p.id);
    if (Object.keys(exam.parts).sort().join() !== [...partIds].sort().join()) errors.push(`${exam.id}: andere onderdelen dan in format.yaml`);
    for (const part of level.parts) {
      const content = exam.parts[part.id];
      const at = `${exam.id}/${part.id}`;
      const err = (msg) => errors.push(`${at}: ${msg}`);
      const chaptersOk = (list, where) => {
        if (!list?.length || !list.every((c) => known.chapters.has(c))) err(`${where}: onbekend hoofdstuk`);
      };
      if (!SCORED.includes(part.skill)) {
        if (!level.tips?.length) err('geen tips bij het nalezen');
        chaptersOk(content?.chapters, 'chapters');
        if (!filled(content?.task) || !filled(content.item?.model)) err('opdracht of voorbeeldtekst ontbreekt');
        continue;
      }
      const all = itemsOf(content);
      const ids = all.flatMap(({ item }) => pointKeys(item));
      if (new Set(ids).size !== ids.length || ids.some((id) => !id)) err('ids ontbreken of zijn dubbel');
      if (ids.length !== part.points) err(`${ids.length} punten in plaats van ${part.points}`);
      const sectionIds = content.map((s) => s.id);
      for (const s of content) for (const b of s.blocks) {
        const where = `${s.id} ${b.title ?? ''}`.trim();
        if (b.textFrom && !sectionIds.includes(b.textFrom)) err(`${where}: textFrom bestaat niet`);
        if (part.skill === 'listen' && !b.say && !b.lines?.every((l) => splitLine(l).name && !/[:.]/.test(splitLine(l).name))) err(`${where}: geen geluid, of een regel zonder naam`);
        if (part.skill !== 'language') chaptersOk(b.chapters, where);
      }
      for (const { item } of all) {
        checkItem(item, (msg) => err(`${item.id}: ${msg}`));
        if (part.skill === 'language' && !known.topics.has(item.topic)) err(`${item.id}: onbekend topic „${item.topic}”`);
      }
      checkSpread(content, err);
    }
  }
  return errors;
}
