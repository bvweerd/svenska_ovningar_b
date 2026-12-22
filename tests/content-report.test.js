import { describe, it, expect } from 'vitest';
import { report, loadChapters, forms, tokens, swedishOf, strand } from '../scripts/content-report.mjs';
import { root, name } from '../scripts/sibling.mjs';
import { methodData } from '../scripts/method.mjs';

describe('report on content and didactics', () => {
  it('recognises word forms from the word list', () => {
    const verb = forms({ sv: 'att simma' });
    expect(verb.head).toBe('simma');
    expect(verb.stem).toBe('simm');
    const noun = forms({ sv: 'en resa', def: 'resan', pl: 'resor', plDef: 'resorna' });
    expect([...noun.exact]).toEqual(expect.arrayContaining(['resa', 'resan', 'resor', 'resorna']));
  });

  it('takes only Swedish from a question, with all variants', () => {
    const sv = swedishOf({ type: 'translate', prompt: 'Ik zwem.', answers: ['Jag {simmar|badar}[ ofta].'] });
    expect(tokens(sv)).toEqual(['Jag', 'simmar', 'badar', 'ofta']);
  });

  it('assigns questions to a strand', () => {
    const q = (item, ex = {}, section = 'oefeningen') => ({ item, parent: item, ex, section });
    expect(strand(q({ type: 'gap' }))).toBe('vorm');
    expect(strand(q({ type: 'mc' }, { text: 'Hej!' }))).toBe('input');
    expect(strand(q({ type: 'translate' }, { kind: 'situatie' }))).toBe('output');
  });

  it('makes a report with all parts for this site', () => {
    const md = report({ site: name, chapters: loadChapters(root) });
    for (const h of ['## Points of attention', '## Structure per chapter', '## Vocabulary', '## Texts: known words', '## Grammar', '## Can-do goals']) {
      expect(md).toContain(h);
    }
  });

  it('makes the data for the page Verantwoording', () => {
    const d = methodData(loadChapters(root));
    expect(d.totals.chapters).toBe(d.chapters.length);
    expect(d.totals.questions).toBe(d.chapters.reduce((n, c) => n + c.qs, 0));
    const s = d.totals.strands;
    expect(s.input + s.output + s.vorm).toBe(d.totals.questions);
    for (const c of d.chapters) {
      expect(c.used).toBeLessThanOrEqual(c.vocab);
      expect(c.feedback).toBeLessThanOrEqual(c.produce);
    }
    // No Markdown in the points of attention: the page shows plain text.
    for (const a of d.attention) expect(a.text).not.toMatch(/`|\*\*/);
  });
});
