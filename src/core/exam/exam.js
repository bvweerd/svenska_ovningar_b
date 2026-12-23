// The mock exam: scoring a part, advice after it, and the clock. Pure. Content: content/exams/ (see checkExams in
// validate.js for its shape), storage: app/exam.js.
//
//   exam.parts[<part id>] = [section]  (reading, listening, language)  or a task (writing)
//   section = { id, title, instruction, plays?, blocks: [{ title?, text? | say? | lines?, textFrom?, chapters?, items }] }
//
// A point is one choice or one gap. Its key is the item id, with .1, .2 … behind it for an item with several gaps.
import { expand, normalize, variants } from '../check/normalize.js';
import { fold, levenshtein } from '../check/diagnose.js';

/** All items of a part or section, with the block and section they are in. */
export const itemsOf = (sections) => [].concat(sections)
  .flatMap((section) => section.blocks.flatMap((block) => block.items.map((item) => ({ item, block, section }))));

export const pointKeys = (item) => (item.type === 'gap' && item.gaps.length > 1 ? item.gaps.map((_, i) => `${item.id}.${i + 1}`) : [item.id]);

/** One small slip per long word is fine in a short answer of your own, but never in a number. */
function nearly(input, want) {
  const a = input.split(' ');
  const b = want.split(' ');
  return a.length === b.length && a.every((w, i) => w === b[i]
    || (b[i].length >= 5 && !/\d/.test(w + b[i]) && levenshtein(fold(w), fold(b[i])) <= 1));
}

const patterns = new WeakMap();
/** All accepted answers, written out once per question: with many optional words that takes a while. */
function variantsOf(spec) {
  if (!patterns.has(spec)) patterns.set(spec, variants(spec.answers));
  return patterns.get(spec);
}

/** Is this written answer right? spec.lenient: a small spelling mistake does not count (as in the real exam). */
export function gapRight(input, spec) {
  const n = normalize(input);
  if (!n) return false;
  const all = variantsOf(spec);
  return all.includes(n) || (!!spec.lenient && all.some((want) => nearly(n, want)));
}

/** Right or wrong per point of an item. value: option index, true/false, or a list of texts; missing = wrong. */
export function gradeItem(item, value) {
  if (item.type === 'gap') return item.gaps.map((spec, i) => gapRight(value?.[i], spec));
  return [value === item.answer];
}

export const isAnswered = (item, value) => (item.type === 'gap'
  ? item.gaps.every((_, i) => !!normalize(value?.[i]))
  : value !== null && value !== undefined);

/** @returns { score, total, wrong: [point key] } */
export function scorePart(sections, answers) {
  const points = itemsOf(sections).flatMap(({ item }) => {
    const right = gradeItem(item, answers?.[item.id]);
    return pointKeys(item).map((key, i) => ({ key, ok: right[i] }));
  });
  const wrong = points.filter((p) => !p.ok).map((p) => p.key);
  return { score: points.length - wrong.length, total: points.length, wrong };
}

/** Score per section, from the keys of the wrong points (these are saved with the result). */
export const sectionScores = (sections, wrong) => sections.map((section) => {
  const keys = itemsOf(section).flatMap(({ item }) => pointKeys(item));
  return { id: section.id, title: section.title, total: keys.length, score: keys.filter((k) => !wrong.includes(k)).length };
});

/**
 * What to practise, the most mistakes first: → [{ topic, n }] for items with a grammar topic, [{ chapter, n }] for
 * texts (a text belongs to the chapters with the same theme or kind of language).
 */
export function advice(sections, wrong) {
  const topics = new Map();
  const chapters = new Map();
  const add = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
  for (const { item, block } of itemsOf(sections)) {
    const n = pointKeys(item).filter((k) => wrong.includes(k)).length;
    if (!n) continue;
    if (item.topic) add(topics, item.topic, n);
    else (block.chapters ?? []).forEach((c) => add(chapters, c, n));
  }
  const sorted = (map, name) => [...map].map(([key, n]) => ({ [name]: key, n })).sort((a, b) => b.n - a.n);
  return { topics: sorted(topics, 'topic'), chapters: sorted(chapters, 'chapter') };
}

export const wordCount = (text) => String(text ?? '').match(/[\p{L}\p{N}]+(?:[-'’:][\p{L}\p{N}]+)*/gu)?.length ?? 0;

// ---------- The clock ----------
// Only the time with the page open counts. A longer gap between two ticks means that the device slept.
const SLEEP = 120000;
export const addTime = (used, delta) => used + (delta > 0 && delta <= SLEEP ? delta : 0);
export const timeLeft = (used, minutes) => Math.max(0, minutes * 60000 - used);
export function clockText(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** The number of minutes to announce when the time left passes it, or null. */
export const announceAt = (before, after) => [10, 5, 1].find((m) => before > m * 60000 && after <= m * 60000) ?? null;

/** Speaker and words of a line "Namn: …". */
export function splitLine(line) {
  const at = Math.max(0, line.indexOf(': '));
  return { name: line.slice(0, at), text: line.slice(at + 2) };
}

/** All accepted answers written out (for the content checks). */
export const accepted = (spec) => [].concat(spec.answers).flatMap((a) => expand(a));
