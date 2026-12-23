import { describe, it, expect } from 'vitest';
import { loadChapters } from '../scripts/content-report.mjs';
import { root } from '../scripts/sibling.mjs';
import { swedishTexts, unknownWords, loadExams, loadAllowed, misspelled, hasHunspell } from '../scripts/spelling.mjs';

// In CI hunspell is always there (test.yml installs it); there the test fails when it is missing.
describe.runIf(hasHunspell() || process.env.CI)('spelling of the Swedish (hunspell sv_SE + content/stavning.txt)', () => {
  const chapters = [...loadChapters(root), ...loadExams(root)];

  it('every word is in the dictionary or in the list of approved words', () => {
    const bad = unknownWords(chapters, loadAllowed());
    const lines = [...bad].map(([w, where]) => `${w}  (${[...where].slice(0, 3).join('; ')})`);
    expect(lines, 'Typo? Correct it. Right word? Put it in content/stavning.txt (npm run spelling -- --write).').toEqual([]);
  });

  it('the list has no words that the dictionary already knows or that no longer occur anywhere', () => {
    const allowed = [...loadAllowed()];
    const known = misspelled(allowed);
    const used = new Set(chapters.flatMap((ch) => swedishTexts(ch)).flatMap(([, t]) => (t.match(/\p{L}+/gu) ?? []).map((w) => w.toLowerCase())));
    const extra = allowed.filter((w) => !known.has(w) || !used.has(w));
    expect(extra).toEqual([]);
  });

  it('recognises a typo and leaves alone the wrong sentence of find the mistake and Dutch in brackets', () => {
    const ch = {
      chapter: 1,
      vocab: [{ sv: 'en lampa', def: 'lampan', ex: 'Vi köper en **lampa**.' }],
      sections: [{ id: 'x', exercises: [{ id: 'e', items: [
        { id: 'a', type: 'translate', answers: ['Jag {heter|är} Bram.', 'Jag bor i Sveriqe.'] },
        { id: 'b', type: 'gap', text: 'en lampa → ___ (de lamp)', gaps: [{ answers: ['lampan'] }] },
        { id: 'c', type: 'findError', sentence: 'Bram läsar en tidning.', answers: ['Bram läser en tidning.'] },
      ] }] }],
    };
    expect([...unknownWords([ch], new Set(['bram'])).keys()]).toEqual(['Sveriqe']);
  });
});
