import { describe, it, expect, beforeEach } from 'vitest';
import { answerTiles, distractorTiles, isSentence, setKnownWords, tileAnswer } from '../src/ui/items/tiles.js';

describe('word tiles', () => {
  beforeEach(() => setKnownWords(['jag', 'mötet', 'det'], ['Anna']));
  it('makes tiles of the first answer, without punctuation', () => {
    expect(answerTiles(['Mötet hölls {i går|igår} klockan tre.'])).toEqual(['mötet', 'hölls', 'i', 'går', 'klockan', 'tre']);
  });
  it('shows the right answer without optional parts, the way the tiles lay it', () => {
    expect(tileAnswer(['Vi har väntat [i ]två timmar.', 'Vi väntade [i ]två timmar.'])).toBe('Vi har väntat två timmar.');
    expect(tileAnswer(['Jag är trött.'])).toBe('Jag är trött.');
  });
  it('keeps names with a capital', () => {
    expect(answerTiles(['Anna sa att hon var trött.'])[0]).toBe('Anna');
  });
  it('distractors come from feedback and the source sentence, not from the answer', () => {
    const d = distractorTiles({ answers: ['Mötet hölls i går.'], feedback: [{ match: 'Mötet hålls i går.', tip: 'x' }] }, { source: 'Mötet hålls i går.' });
    expect(d).toEqual(['hålls']);
  });
  it('at most three distractors', () => {
    const d = distractorTiles({ answers: ['ett två tre.'] }, { source: 'fyra fem sex sju åtta' });
    expect(d.length).toBe(3);
  });
  it('short answers are not a sentence', () => {
    expect(isSentence(['förra året'])).toBe(false);
    expect(isSentence(['Jag har ingen bil.'])).toBe(true);
  });
  it('case-sensitive: the wrong capital is a distractor (issue #11)', () => {
    const spec = { answers: ['Vi ses på måndag.'], caseSensitive: true };
    expect(distractorTiles(spec, { source: 'Vi ses på Måndag.' })).toEqual(['Måndag']);
  });
});
