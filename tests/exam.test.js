import { describe, it, expect } from 'vitest';
import { addTime, advice, announceAt, clockText, gapRight, gradeItem, isAnswered, pointKeys, scorePart, sectionScores, splitLine, timeLeft, wordCount } from '../src/core/exam/exam.js';
import { empty, parseProgress } from '../src/core/progress/schema.js';
import { mergeStates } from '../src/core/progress/merge.js';
import { getExam, saveExam } from '../src/core/progress/extras.js';
import { hasProgress } from '../src/core/progress/record.js';

const mc = { id: 'q1', type: 'mc', options: ['a', 'b', 'c', 'd'], answer: 0 };
const tf = { id: 'q2', type: 'truefalse', answer: false };
const gaps = { id: 'q3', type: 'gap', gaps: [{ answers: ['vård'] }, { answers: ['sömn'] }] };
const lang = { id: 'q4', type: 'mc', topic: 'passiv-s', options: ['a', 'b', 'c', 'd'], answer: 1 };
const sections = [
  { id: 's1', title: 'Del 1', blocks: [{ chapters: [22, 15], items: [mc, tf] }] },
  { id: 's2', title: 'Del 2', blocks: [{ chapters: [15], items: [gaps] }, { items: [lang] }] },
];

describe('scoring a part of the mock exam', () => {
  it('counts a point per choice and per gap; nothing filled in is wrong', () => {
    expect(pointKeys(gaps)).toEqual(['q3.1', 'q3.2']);
    expect(scorePart(sections, { q1: 0, q2: false, q3: ['vård', 'somn'], q4: 1 })).toEqual({ score: 4, total: 5, wrong: ['q3.2'] });
    expect(scorePart(sections, {})).toEqual({ score: 0, total: 5, wrong: ['q1', 'q2', 'q3.1', 'q3.2', 'q4'] });
    expect(scorePart(sections, undefined).score).toBe(0);
  });

  it('the first option and false are answers too', () => {
    expect(isAnswered(mc, 0)).toBe(true);
    expect(isAnswered(tf, false)).toBe(true);
    expect(isAnswered(tf, undefined)).toBe(false);
    expect(isAnswered(gaps, ['x', ' '])).toBe(false);
    expect(gradeItem(tf, null)).toEqual([false]);
  });

  it('a short answer may have a small spelling mistake, but not another number', () => {
    const spec = { lenient: true, answers: ['[{Minst |Högst }]{fjorton|14} dagar'] };
    expect(gapRight('Fjorton dagar.', spec)).toBe(true);
    expect(gapRight('fjortn dagar', spec)).toBe(true);
    expect(gapRight('14 dagar', spec)).toBe(true);
    expect(gapRight('15 dagar', spec)).toBe(false);
    expect(gapRight('fyrtio dagar', spec)).toBe(false);
    expect(gapRight('', spec)).toBe(false);
    expect(gapRight('fjortn dagar', { answers: spec.answers })).toBe(false);
  });

  it('gives the score per section and the most needed practice first', () => {
    const wrong = ['q1', 'q3.1', 'q3.2', 'q4'];
    expect(sectionScores(sections, wrong).map((s) => [s.score, s.total])).toEqual([[1, 2], [0, 3]]);
    expect(advice(sections, wrong)).toEqual({ topics: [{ topic: 'passiv-s', n: 1 }], chapters: [{ chapter: 15, n: 3 }, { chapter: 22, n: 1 }] });
    expect(advice(sections, [])).toEqual({ topics: [], chapters: [] });
  });

  it('counts words and splits lines', () => {
    expect(wordCount('Jag bor i Malmö-området, sa hon – 40 år!')).toBe(8);
    expect(wordCount('  ')).toBe(0);
    expect(splitLine('Per: Ja: nu.')).toEqual({ name: 'Per', text: 'Ja: nu.' });
  });
});

describe('the clock', () => {
  it('counts the time with the page open, not a sleeping device', () => {
    expect(addTime(1000, 1000)).toBe(2000);
    expect(addTime(1000, 3600000)).toBe(1000);
    expect(addTime(1000, -50)).toBe(1000);
    expect(timeLeft(59 * 60000, 60)).toBe(60000);
    expect(timeLeft(61 * 60000, 60)).toBe(0);
    expect(clockText(61000)).toBe('1:01');
    expect(clockText(3600000)).toBe('60:00');
  });

  it('announces 10, 5 and 1 minutes once', () => {
    expect(announceAt(600500, 599500)).toBe(10);
    expect(announceAt(599500, 598500)).toBe(null);
    expect(announceAt(60001, 60000)).toBe(1);
  });
});

describe('results in the progress', () => {
  it('keeps the best score, counts as a practice day, and survives export, import and merging', () => {
    let s = saveExam(empty(), 'a/lasa', { score: 28, total: 35, wrong: [], timed: true }, 1000);
    s = saveExam(s, 'a/lasa', { score: 7, total: 35, wrong: ['l1-1'], timed: false }, 2000);
    expect(getExam(s, 'a/lasa')).toMatchObject({ score: 7, best: 0.8, at: 2000 });
    expect(s.days).toHaveLength(1);
    expect(hasProgress(s)).toBe(true);
    const back = parseProgress(JSON.stringify(s));
    expect(back.exams).toEqual(s.exams);
    const other = saveExam(saveExam(empty(), 'a/lasa', { score: 35, total: 35, wrong: [] }, 500), 'a/skriva', { checks: ['x'], of: 8, words: 360 }, 600);
    for (const m of [mergeStates(back, other), mergeStates(other, back)]) {
      expect(m.exams['a/lasa']).toMatchObject({ score: 7, best: 1 });
      expect(m.exams['a/skriva']).toMatchObject({ checks: ['x'], words: 360 });
    }
  });

  it('reads progress from before the mock exam, and refuses a broken file', () => {
    const { exams: _, ...old } = empty();
    expect(parseProgress(old).exams).toEqual({});
    expect(mergeStates(old, empty()).exams).toEqual({});
    expect(() => parseProgress({ ...old, exams: [] })).toThrow();
  });
});
