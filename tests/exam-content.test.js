// The content of the mock exams (content/exams/).
import { describe, it, expect } from 'vitest';
import { exams, examFormat } from '../src/app/exam.js';
import { course } from '../src/app/content.js';
import { checkExams } from '../src/core/exam/validate.js';
import { accepted, gapRight, itemsOf, wordCount } from '../src/core/exam/exam.js';

const known = {
  chapters: new Set(course.map((c) => c.chapter)),
  topics: new Set(course.flatMap((c) => (c.grammar ?? []).map((g) => g.id))),
};
const copy = (x) => JSON.parse(JSON.stringify(x));

describe('content of the mock exams', () => {
  const scored = () => exams.flatMap((e) => e.format.parts.filter((p) => Array.isArray(e.parts[p.id])).map((p) => ({ exam: e, part: p, sections: e.parts[p.id] })));

  it('is complete: ids, right answers, explanations, chapters, topics and an even spread', () => {
    expect(checkExams(examFormat, exams, known)).toEqual([]);
  });

  it('the check finds mistakes', () => {
    const mc = (sections) => itemsOf(sections).map(({ item }) => item).filter((i) => i.type === 'mc');
    const broken = (change) => {
      const e = copy(exams[0]);
      change(e.parts, e);
      return checkExams(examFormat, [e], known).join('\n');
    };
    expect(broken((p) => { mc(p.lasa)[0].answer = 9; })).toContain('answer wijst niet');
    expect(broken((p) => { mc(p.lasa)[0].explain = ' '; })).toContain('uitleg');
    expect(broken((p) => { mc(p.lasa)[1].id = mc(p.lasa)[0].id; })).toContain('dubbel');
    expect(broken((p) => { itemsOf(p.lasa).forEach(({ item }) => { if (item.type === 'truefalse') item.answer = true; }); })).toContain('stellingen');
    expect(broken((p) => { mc(p.sprak).forEach((i) => { i.answer = 0; }); })).toContain('keer goed');
    expect(broken((p) => { p.sprak[0].blocks[0].items[0].topic = 'x'; })).toContain('onbekend topic');
    expect(broken((p) => { p.sprak[0].blocks[0].items.pop(); })).toContain('punten in plaats van');
    expect(broken((p) => { p.hora.flatMap((x) => x.blocks).find((b) => b.lines).lines[0] = 'geen naam'; })).toContain('regel zonder naam');
    expect(broken((p, e) => { e.level = 'x'; })).toContain('onbekend niveau');
  });

  it('the right option is not recognisable as the longest one', () => {
    for (const { exam, sections } of scored()) {
      const mc = itemsOf(sections).map(({ item }) => item).filter((i) => i.type === 'mc' && i.options.length === 4);
      const longest = mc.filter((i) => i.options.every((o, k) => k === i.answer || o.length < i.options[i.answer].length));
      expect(longest.length / mc.length, `${exam.id} ${sections[0].id}`).toBeLessThanOrEqual(0.4);
    }
  });

  it('every accepted answer counts as right, and is short enough to type', () => {
    for (const { sections } of scored()) for (const { item } of itemsOf(sections)) for (const spec of item.gaps ?? []) for (const a of accepted(spec)) {
      expect(gapRight(a, spec), `${item.id}: ${a}`).toBe(true);
      expect(a).not.toMatch(/[|{}[\]]/);
    }
  });

  it('the text with gaps is exactly what is read aloud', () => {
    for (const { sections } of scored()) for (const { item, block } of itemsOf(sections)) {
      if (!block.say || !(item.gaps?.length > 1)) continue;
      let i = 0;
      expect(item.text.replace(/___/g, () => item.gaps[i++].answers[0])).toBe(block.say);
    }
  });

  it('a word quoted from the text is in the text', () => {
    for (const { sections } of scored()) for (const s of sections) for (const b of s.blocks) {
      if (!b.textFrom) continue;
      const text = sections.find((x) => x.id === b.textFrom).blocks[0].text.replace(/\s+/g, ' ');
      for (const it of b.items) for (const piece of it.prompt.replace(/\*\*/g, '').replace(/^”|”$/g, '').split('…').map((x) => x.trim()).filter(Boolean)) expect(text).toContain(piece);
    }
  });

  it('the example texts have the length that the task asks for', () => {
    for (const e of exams) {
      const n = wordCount(e.parts.skriva.item.model);
      const [min, max] = e.format.parts.find((p) => p.skill === 'write').words;
      expect(n, e.id).toBeGreaterThanOrEqual(min);
      expect(n, e.id).toBeLessThanOrEqual(max);
    }
  });

  it('the notice points to chapters and exercises that exist', () => {
    const ids = course.flatMap((c) => c.exercises.map((x) => x.id));
    expect(examFormat.notice.chapters.filter((c) => !known.chapters.has(c))).toEqual([]);
    expect(examFormat.notice.exercises.filter((x) => !ids.includes(x))).toEqual([]);
  });
});
