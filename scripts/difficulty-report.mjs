// Difficulty per chapter, next to the difficulty line (PLAN.md in svenska_ovningar).
// Usage: npm run difficulty-report
//
// How it is measured (see also CLAUDE.md):
// - questions: all items, the steps of `steps` separately, without the sections herhaling and eindtoets and
//   without the generated vocabulary;
// - answer sentence: words in the first right answer of translate, transform, order and findError
//   ([..] removed, {a|b} → a), and in the sentence of gap (___ counts as one word);
// - reading text: `text` of exercises without `listen: true`;
// - produced: translate, transform, order, findError, gap and free relative to all questions.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as yaml from 'js-yaml';

import { root } from './sibling.mjs';
import { isProduce, hasAnswerSentence } from '../src/core/items/index.js';

/** The difficulty line: per level the reading text (words), the answer sentence (words) and the minimum number of questions. */
export const LINE = [
  { level: 'A1', from: 1, to: 6, text: [70, 120], easy: [30, 80], easyCount: 4, answer: [4, 6], questions: 80 },
  { level: 'A2', from: 7, to: 12, text: [120, 200], easy: [40, 120], easyCount: 4, story: [200, 400], answer: [6, 9], questions: 80 },
  { level: 'B1', from: 13, to: 24, text: [200, 350], easy: [60, 180], easyCount: 4, story: [300, 600], answer: [8, 12], questions: 70 },
  { level: 'B2', from: 25, to: 30, text: [350, 500], easy: [80, 250], easyCount: 4, story: [400, 800], answer: [10, 15], questions: 70 },
];

export const words = (s) => (String(s).match(/[\p{L}\d'-]+/gu) ?? []).length;
const firstAnswer = (a) => String([].concat(a)[0] ?? '').replace(/\[[^\]]*\]/g, '').replace(/\{([^|}]*)[^}]*\}/g, '$1');
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function measure(ch) {
  const lens = [];
  let total = 0;
  let produce = 0;
  for (const s of ch.sections ?? []) {
    if (s.id === 'herhaling' || s.id === 'eindtoets') continue;
    for (const ex of s.exercises) for (const it of ex.items) {
      for (const x of it.type === 'steps' ? it.steps : [it]) {
        total++;
        if (isProduce(x)) produce++;
        if (hasAnswerSentence(x) && x.answers) lens.push(words(firstAnswer(x.answers)));
        else if (x.type === 'gap' && x.text) lens.push(words(x.text.replace(/___/g, 'x')));
      }
    }
  }
  const all = (ch.sections ?? []).flatMap((s) => s.exercises);
  // Easy texts (kind: makkelijk) are shorter on purpose, stories (kind: verhaal) stand apart: do not count them as reading text.
  const texts = all.filter((ex) => ex.text && !ex.listen && ex.kind !== 'makkelijk' && ex.kind !== 'verhaal').map((ex) => ex.text);
  return {
    chapter: ch.chapter,
    questions: total,
    answer: mean(lens),
    produce: total ? produce / total : 0,
    text: texts.reduce((n, t) => n + words(t), 0),
    easy: all.filter((ex) => ex.kind === 'makkelijk').length,
    situation: all.filter((ex) => ex.kind === 'situatie').reduce((n, ex) => n + ex.items.length, 0),
  };
}

const lineFor = (n) => LINE.find((l) => n >= l.from && n <= l.to);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = path.join(root, 'content', 'chapters');
  const chapters = fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()
    .map((f) => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')));
  console.log('chap   level   items answer words    produced    reading       easy situation   (! = below the line)');
  let below = 0;
  for (const ch of chapters) {
    const m = measure(ch);
    const l = lineFor(ch.chapter);
    const flag = (bad) => (bad ? '!' : ' ');
    const q = l && m.questions < l.questions;
    const a = l && m.answer < l.answer[0];
    const t = l && m.text < l.text[0];
    if (q || a || t || (ch.chapter >= 1 && m.easy < (l?.easyCount ?? 2)) || (ch.chapter >= 5 && m.situation < 4)) below++;
    console.log(
      String(ch.chapter).padStart(4),
      (l?.level ?? '-').padStart(7),
      `${String(m.questions).padStart(6)}${flag(q)}`,
      `${m.answer.toFixed(1).padStart(10)}${flag(a)}`,
      `${Math.round(m.produce * 100)}%`.padStart(11),
      `${String(m.text).padStart(9)}${flag(t)}`,
      `${String(m.easy).padStart(9)}${flag(ch.chapter >= 1 && m.easy < (l?.easyCount ?? 2))}`,
      `${String(m.situation).padStart(8)}${flag(ch.chapter >= 5 && m.situation < 4)}`,
    );
  }
  console.log(`\nTarget line: ${LINE.map((l) => `${l.level} (H${l.from}–${l.to}) text ${l.text.join('–')}, answer sentence ${l.answer.join('–')}, ≥ ${l.questions} questions`).join('; ')}.`);
  console.log(`${below} chapter(s) are below the line on at least one point.`);
}
