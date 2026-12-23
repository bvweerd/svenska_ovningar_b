// The rules of the level test over all chapters (core/progress/level-test.js), and how its result is kept.
import { describe, it, expect } from 'vitest';
import * as L from '../src/core/progress/level-test.js';
import { empty, parseProgress, normalize } from '../src/core/progress/schema.js';
import { mergeStates } from '../src/core/progress/merge.js';
import { rng } from '../src/core/content/build.js';
import { openChapters } from '../src/app/content.js';
import { selfChecking } from '../src/core/items/index.js';

const choose = (id, topic) => ({ id, topic, type: 'mc', prompt: id, options: ['a', 'b'], answer: 0 });
const write = (id, topic) => ({ id, topic, type: 'gap', text: `${id} ___`, gaps: [{ answers: ['x'] }] });
const chapter = (n) => ({
  chapter: n,
  available: true,
  grammar: [{ id: 'a' }, { id: 'b' }],
  exercises: [{ id: 'oef', topic: 'a', items: [
    ...[1, 2, 3, 4].map((i) => choose(`c${i}`, i % 2 ? 'a' : 'b')),
    ...[1, 2, 3, 4, 5, 6].map((i) => write(`w${i}`, i % 2 ? 'a' : 'b')),
  ] }],
});
const chapters = Array.from({ length: 8 }, (_, i) => chapter(i));

/** Plays a whole test; ok(chapter number, how manieth question in it) says whether the answer is right. */
function play(ok, { state = empty(), list = chapters, rand = rng(1), now = 1000 } = {}) {
  let s = L.startTest(state, list, now, rand);
  const asked = [];
  while (s.levelTest.run) {
    const q = L.currentQuestion(s, list);
    const nth = asked.filter((a) => a.chapter === q.chapter.chapter).length;
    asked.push({ chapter: q.chapter.chapter, kind: q.item.type === 'mc' || selfChecking(q.item) ? 'choose' : 'write', topic: q.item.topic ?? q.ex.topic, k: s.levelTest.run.now });
    s = L.answerTest(s, list, s.levelTest.run.now, ok(q.chapter.chapter, nth), now + asked.length, rand);
  }
  return { state: s, last: s.levelTest.last, asked, per: (n) => asked.filter((a) => a.chapter === n) };
}
const verdicts = (last) => Object.values(last.chapters).map((c) => c.s);

describe('level test: rules', () => {
  it('stops early: after two chapters in a row that are not there yet', () => {
    const { last, asked } = play(() => false);
    expect(asked.map((a) => a.chapter)).toEqual([0, 0, 1, 1]);
    expect(last.chapters).toEqual({ 0: { s: 'notYet', good: 0, total: 2 }, 1: { s: 'notYet', good: 0, total: 2 } });
    expect(last.start).toBe(0);
  });

  it('skips ahead: after three strong chapters one written answer is enough', () => {
    const { last, asked, per } = play(() => true);
    expect(chapters.map((c) => per(c.chapter).length)).toEqual([2, 2, 2, 1, 1, 1, 1, 1]);
    expect(per(0).map((a) => a.kind)).toEqual(['choose', 'write']);
    expect(per(5).map((a) => a.kind)).toEqual(['write']);
    expect(asked.map((a) => a.chapter)).toEqual([...asked.map((a) => a.chapter)].sort((a, b) => a - b));
    expect(new Set(verdicts(last))).toEqual(new Set(['strong']));
    expect(last.start).toBeNull();
  });

  it('one right and one wrong: a third question decides', () => {
    expect(play((ch, nth) => ch !== 1 || nth !== 0).last.chapters[1]).toEqual({ s: 'shaky', good: 2, total: 3 });
    expect(play((ch, nth) => ch !== 1 || nth === 0).last.chapters[1]).toEqual({ s: 'notYet', good: 1, total: 3 });
    // Also while skipping ahead: a first miss there can still become shaky.
    expect(play((ch, nth) => ch !== 5 || nth !== 0).last.chapters[5]).toEqual({ s: 'shaky', good: 2, total: 3 });
  });

  it('a second question in a chapter is about another topic', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { per } = play(() => true, { rand: rng(seed) });
      expect(new Set(per(0).map((a) => a.topic)).size).toBe(2);
    }
  });

  it('start: the border between strong and not yet; a slip before that does not send you back', () => {
    const NAME = { S: 'strong', h: 'shaky', N: 'notYet' };
    // S strong, h shaky, N not yet; chapters without a letter were not asked.
    const start = (text) => L.startChapter(chapters, new Map([...text].map((x, i) => [i, { s: NAME[x] }])));
    expect(start('SSSSSSSS')).toBeNull();
    expect(start('NN')).toBe(0);
    expect(start('NSNN')).toBe(0); // one lucky chapter
    expect(start('SSSSNN')).toBe(4);
    expect(start('SShSSNN')).toBe(5);
    expect(start('ShhSSNN')).toBe(5);
    expect(start('SNSSSNN')).toBe(5);
    expect(start('SSShNN')).toBe(3); // shaky just before the border: start there
    expect(start('SShSSNSS')).toBeNull(); // only gaps
    expect(start('SSSSSSSh')).toBe(7);
  });

  it('the same answers always give the same result, whatever questions come up', () => {
    const know = (ch) => ch < 4;
    const first = play(know, { rand: rng(1) }).last;
    for (let seed = 2; seed < 10; seed++) {
      const { last } = play(know, { rand: rng(seed) });
      expect([last.chapters, last.start]).toEqual([first.chapters, first.start]);
    }
  });
});

describe('level test: state', () => {
  it('does not touch anything else in the progress', () => {
    const before = normalize({ items: { '0/oef/c1': { s: 'wrong', at: 5, h: 'h' } }, srs: { x: { box: 2 } }, ex: { '0/oef': { best: 0.5 } }, days: ['2026-01-01'], prefs: { voice: 'v' } });
    const copy = structuredClone(before);
    const { state } = play((ch) => ch < 3, { state: before });
    const { levelTest, ...rest } = state;
    const { levelTest: _, ...old } = copy;
    expect(rest).toEqual(old);
    expect(before).toEqual(copy);
    expect(levelTest.last.start).toBe(3);
  });

  it('a retake draws other questions, and keeps the old result until the new one is there', () => {
    const one = play(() => false);
    const busy = L.startTest(one.state, chapters, 2000);
    expect(busy.levelTest.last).toEqual(one.last);
    const two = play(() => false, { state: one.state, now: 2000, rand: rng(7) });
    expect(two.asked.filter((a) => one.asked.some((b) => b.k === a.k))).toEqual([]);
    expect(two.last.at).toBeGreaterThan(one.last.at);
    // Also after starting again halfway.
    const again = L.startTest(busy, chapters, 3000);
    expect(again.levelTest.run.seen).toEqual(one.asked.map((a) => a.k));
  });

  it('continues with the same question, or with another one if it no longer exists', () => {
    const s = L.startTest(empty(), chapters, 1);
    expect(L.resumeTest(s, chapters)).toBe(s);
    const gone = { ...s, levelTest: { run: { ...s.levelTest.run, now: '0/weg/1' } } };
    expect(L.currentQuestion(gone, chapters)).toBeNull();
    expect(L.currentQuestion(L.resumeTest(gone, chapters), chapters).chapter.chapter).toBe(0);
  });

  it('an answer to another question than the current one does not count', () => {
    const s = L.startTest(empty(), chapters, 1);
    expect(L.answerTest(s, chapters, '3/oef/c1', true)).toBe(s);
  });

  it('merging: the newest result; a test in progress only if it is newer than that', () => {
    const last = (at) => ({ startedAt: at - 5, at, chapters: {}, start: 0, seen: [] });
    const run = (startedAt) => ({ startedAt, at: startedAt + 1, answers: [], now: 'x', seen: [] });
    const merge = (a, b) => mergeStates({ ...empty(), levelTest: a }, { ...empty(), levelTest: b }).levelTest;
    expect(merge({ last: last(10) }, { last: last(20) })).toEqual({ last: last(20) });
    expect(merge({ last: last(20) }, { run: run(15) })).toEqual({ last: last(20) });
    expect(merge({ last: last(20) }, { run: run(30) })).toEqual({ last: last(20), run: run(30) });
    expect(mergeStates(empty(), { v: 2, items: {}, ex: {} }).levelTest).toEqual({});
  });

  it('export and import: the result comes along, a broken one is left out', () => {
    const { state } = play((ch) => ch < 3);
    expect(parseProgress(JSON.stringify(state)).levelTest).toEqual(state.levelTest);
    const broken = { ...state, levelTest: { last: { chapters: 'x' }, run: { answers: [null], seen: [] } } };
    expect(parseProgress(JSON.stringify(broken)).levelTest).toEqual({});
    expect(parseProgress({ v: 2, items: {}, ex: {} }).levelTest).toEqual({});
  });
});

describe('level test: the real chapters', () => {
  it('every chapter takes part, with enough questions for a retake', () => {
    expect(L.testable(openChapters())).toEqual(openChapters());
    for (const c of openChapters()) {
      const { choose: c1, write: w1 } = L.questionPool(c);
      expect(c1.length, `chapter ${c.chapter}`).toBeGreaterThanOrEqual(2);
      expect(w1.length, `chapter ${c.chapter}`).toBeGreaterThanOrEqual(4);
    }
  });

  it('is short enough, also for a learner with uneven knowledge', () => {
    const list = openChapters();
    expect(play(() => true, { list }).asked.length).toBeLessThanOrEqual(25);
    for (let seed = 1; seed < 30; seed++) {
      const r = rng(seed * 97);
      expect(play(() => r() < 0.85, { list, rand: rng(seed) }).asked.length).toBeLessThanOrEqual(45);
    }
  });
});
