// The register of item types (core/items/) and the renderers (ui/items/) belong together.
import { describe, it, expect } from 'vitest';
import { ITEM_TYPES, answerPart, selfChecking, isGradable, typeName } from '../src/core/items/index.js';
import { RENDERERS } from '../src/ui/items/index.js';

describe('register of item types', () => {
  it('every type has a renderer and the other way round', () => {
    expect(Object.keys(RENDERERS).sort()).toEqual(Object.keys(ITEM_TYPES).sort());
  });

  it('every type has a name and a check', () => {
    for (const t of Object.values(ITEM_TYPES)) {
      expect(typeof t.name, t.type).toBe('string');
      expect(typeof t.validate, t.type).toBe('function');
    }
  });

  it('answer part without its own rule: type and answers', () => {
    expect(answerPart({ type: 'translate', prompt: 'x', answers: ['a'] })).toEqual(['translate', ['a']]);
    expect(answerPart({ type: 'steps', steps: [{ type: 'mc', options: ['a', 'b'], answer: 1 }, { type: 'free' }] }))
      .toEqual(['steps', [['mc', 'b'], ['free']]]);
  });

  it('self-checking and gradable', () => {
    expect(selfChecking({ type: 'mc' })).toBe(true);
    expect(selfChecking({ type: 'gap', gaps: [{ answers: ['a'] }] })).toBe(false);
    expect(selfChecking({ type: 'steps', steps: [{ type: 'listen', options: ['a'] }] })).toBe(true);
    expect(isGradable({ type: 'free' })).toBe(false);
    expect(isGradable({ type: 'gap' })).toBe(true);
    expect(typeName('findError')).toBe('zoek de fout');
  });
});

describe('hints do not give away the answer', () => {
  it('word order with a fixed start: no next word (that gives away the inversion)', async () => {
    const { hintFor } = await import('../src/core/items/index.js');
    const item = { type: 'order', start: 'På morgonen', tokens: ['dricker', 'Bram', 'kaffe'], answers: ['På morgonen dricker Bram kaffe.'] };
    expect(hintFor(item)).toBe(null);
    expect(hintFor({ ...item, help: 'Het werkwoord staat op de tweede plaats.' })).toBe('Het werkwoord staat op de tweede plaats.');
  });
  it('fill in: no first letters', async () => {
    const { hintFor } = await import('../src/core/items/index.js');
    expect(hintFor({ type: 'gap', text: 'Vi ___ (äta) pizza.', gaps: [{ answers: ['åt'] }] })).toBe(null);
  });
  it('translate a word: first letters of the word, not the article', async () => {
    const { hintFor } = await import('../src/core/items/index.js');
    expect(hintFor({ type: 'translate', prompt: 'een ambulance', answers: ['en ambulans'] })).toBe('Het Zweedse woord begint met „am…”.');
    expect(hintFor({ type: 'translate', prompt: 'trots', answers: ['stolt'] })).toBe('Het Zweedse woord begint met „s…”.');
    // A word of 1–2 letters: only the length (the first letter would almost give away the answer).
    expect(hintFor({ type: 'translate', prompt: 'wonen', answers: ['att bo'] })).toBe('Het Zweedse woord heeft twee letters.');
    expect(hintFor({ type: 'translate', prompt: 'eiland', answers: ['en ö'] })).toBe('Het Zweedse woord heeft één letter.');
    expect(hintFor({ type: 'translate', prompt: 'zich aankleden', answers: ['att klä på sig'] })).toBe('Het antwoord begint met „kl…”.');
    expect(hintFor({ type: 'translate', prompt: 'Ik woon in Utrecht.', answers: ['Jag bor i Utrecht.'] })).toBe('Het antwoord begint met „Jag …”.');
  });
  it('a help at exercise level applies to every question without its own help', async () => {
    const { buildChapter } = await import('../src/core/content/build.js');
    const gaps = [{ answers: ['åt'] }];
    const ch = buildChapter({ chapter: 1, sections: [{ id: 's', exercises: [{ id: 'e', help: 'Regel.', items: [{ id: 1, type: 'gap', gaps }, { id: 2, type: 'gap', gaps, help: 'Eigen.' }, { id: 3, type: 'gap', gaps: [{ answers: ['a'], options: ['a', 'b'] }] }] }] }] });
    expect(ch.exercises[0].items.map((it) => it.help)).toEqual(['Regel.', 'Eigen.', undefined]);
  });
  it('otherwise the hint of the grammar card for the topic', async () => {
    const { buildChapter } = await import('../src/core/content/build.js');
    const cardHints = new Map([['starka-verb', 'De klinker verandert.']]);
    const ch = buildChapter({ chapter: 4, sections: [{ id: 's', exercises: [{ id: 'e', topic: 'starka-verb', items: [{ id: 1, type: 'gap', gaps: [{ answers: ['åt'] }] }, { id: 2, type: 'translate', prompt: 'Ik at.', answers: ['Jag åt.'] }] }] }] }, { cardHints });
    expect(ch.exercises[0].items.map((it) => it.help)).toEqual(['De klinker verandert.', undefined]);
  });
});

describe('words in a sentence: forms', () => {
  const verbs = new Map([
    ['göra', { inf: 'göra', kind: 'sterk', pres: 'gör', pret: 'gjorde', sup: 'gjort' }],
    ['jobba', { inf: 'jobba', kind: 'ar', pres: 'jobbar', pret: 'jobbade', sup: 'jobbat' }],
  ]);
  it('lists the forms (verb and noun)', async () => {
    const { formsNote } = await import('../src/core/content/build.js');
    expect(formsNote({ sv: 'att göra' }, verbs)).toBe('Vormen van „göra”: gör (nu) · gjorde (verleden tijd) · har gjort (voltooid).');
    expect(formsNote({ sv: 'en kvart', def: 'kvarten', pl: 'kvartar' })).toBe('Vormen: en kvart · kvarten · kvartar.');
    expect(formsNote({ sv: 'duktig' })).toBe(null);
  });
  it('explains the word with its note after the gap sentence (issue #114)', async () => {
    const { vocabExercises } = await import('../src/core/content/build.js');
    const vocab = [
      { sv: 'en kvart', nl: 'een kwartier', def: 'kvarten', pl: 'kvartar', note: 'Uitleg.', ex: 'Vänta en **kvart**.', exNl: 'Wacht een kwartier.' },
      { sv: 'duktig', nl: 'knap', note: 'Uitleg.', ex: 'Hon är **duktig**.', exNl: 'Zij is knap.' },
      { sv: 'glad', nl: 'blij', ex: 'Hon är **glad**.', exNl: 'Zij is blij.' },
    ];
    const { items } = vocabExercises(vocab, 1).find((e) => e.id === 'woorden-in-zin');
    expect(items.map((it) => it.explain)).toEqual(['Vormen: en kvart · kvarten · kvartar. Uitleg.', 'Uitleg.', undefined]);
  });
  it('gives a tip for a regularised form, only outside the -ar group', async () => {
    const { formTips } = await import('../src/core/content/build.js');
    expect(formTips({ sv: 'att göra' }, 'gjort', verbs)).toEqual([{ match: ['görat', 'gört', 'görit'], tip: '„göra” is onregelmatig: het supinum (na har) is „gjort”.' }]);
    expect(formTips({ sv: 'att jobba' }, 'jobbade', verbs)).toEqual([]);
  });
});

import { alsoCorrect } from '../src/core/check/normalize.js';
describe('alsoCorrect (issue #91)', () => {
  it('shows the other right patterns, not the one of the learner', () => {
    const answers = ['Jag spelar gitarr ibland.', 'Ibland spelar jag gitarr.', 'Jag spelar ibland gitarr.'];
    expect(alsoCorrect(answers, 'jag spelar gitarr ibland')).toEqual(['Ibland spelar jag gitarr.', 'Jag spelar ibland gitarr.']);
  });
  it('skips a pattern when the answer is a variant of it', () => {
    const answers = ['Jag tycker[ att] {den|soppan} är god.', 'Den är {väldigt |mycket |}god.'];
    expect(alsoCorrect(answers, 'Jag tycker den är god.')).toEqual(['Den är väldigt god.']);
  });
  it('gives nothing for one pattern', () => {
    expect(alsoCorrect(['Hej då.'], 'hej då')).toEqual([]);
  });
});

import { reviewVersion } from '../src/core/items/index.js';
describe('reviewVersion (issue #97)', () => {
  const step = (n) => ({ type: 'mc', prompt: `s${n}`, options: ['a', 'b'], answer: 0 });
  const task = { id: 't', type: 'steps', explain: 'Gelukt', steps: [step(1), step(2), step(3), step(4), { type: 'free', prompt: 'vrij' }, step(5)] };
  it('keeps three steps in their order, without free writing and closing sentence', () => {
    const r = reviewVersion(task, () => 0.5);
    expect(r.steps).toHaveLength(3);
    const order = r.steps.map((s) => task.steps.indexOf(s));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(r.steps.some((s) => s.type === 'free')).toBe(false);
    expect(r.explain).toBeUndefined();
    expect(r.id).toBe('t');
  });
  it('picks other steps with another random value', () => {
    const a = reviewVersion(task, () => 0).steps.map((s) => s.prompt).join();
    const b = reviewVersion(task, () => 0.99).steps.map((s) => s.prompt).join();
    expect(a).not.toBe(b);
  });
  it('leaves short tasks and other questions as they are', () => {
    const short = { type: 'steps', steps: [step(1), step(2)] };
    expect(reviewVersion(short)).toBe(short);
    const mc = step(9);
    expect(reviewVersion(mc)).toBe(mc);
  });
});

import { matchedAnswer } from '../src/core/check/normalize.js';
describe('matchedAnswer (issue #99)', () => {
  const answers = ['Jag tycker[ att] {den|soppan} är god.', 'Den är {väldigt |mycket |}god.'];
  it('gives the sentence of the learner, neatly written', () => {
    expect(matchedAnswer(answers, 'jag tycker den är god')).toBe('Jag tycker den är god.');
    expect(matchedAnswer(answers, 'den är god')).toBe('Den är god.');
  });
  it('null when the answer matches no pattern', () => {
    expect(matchedAnswer(answers, 'jag tycker den')).toBe(null);
  });
});
