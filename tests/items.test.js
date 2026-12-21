// Het register van vraagtypen (core/items/) en de renderers (ui/items/) horen bij elkaar.
import { describe, it, expect } from 'vitest';
import { ITEM_TYPES, answerPart, selfChecking, isGradable, typeName } from '../src/core/items/index.js';
import { RENDERERS } from '../src/ui/items/index.js';

describe('register van vraagtypen', () => {
  it('elk type heeft een renderer en andersom', () => {
    expect(Object.keys(RENDERERS).sort()).toEqual(Object.keys(ITEM_TYPES).sort());
  });

  it('elk type heeft een naam en een controle', () => {
    for (const t of Object.values(ITEM_TYPES)) {
      expect(typeof t.name, t.type).toBe('string');
      expect(typeof t.validate, t.type).toBe('function');
    }
  });

  it('antwoorddeel zonder eigen regel: type en antwoorden', () => {
    expect(answerPart({ type: 'translate', prompt: 'x', answers: ['a'] })).toEqual(['translate', ['a']]);
    expect(answerPart({ type: 'steps', steps: [{ type: 'mc', options: ['a', 'b'], answer: 1 }, { type: 'free' }] }))
      .toEqual(['steps', [['mc', 'b'], ['free']]]);
  });

  it('zelf nakijken en nakijkbaar', () => {
    expect(selfChecking({ type: 'mc' })).toBe(true);
    expect(selfChecking({ type: 'gap', gaps: [{ answers: ['a'] }] })).toBe(false);
    expect(selfChecking({ type: 'steps', steps: [{ type: 'listen', options: ['a'] }] })).toBe(true);
    expect(isGradable({ type: 'free' })).toBe(false);
    expect(isGradable({ type: 'gap' })).toBe(true);
    expect(typeName('findError')).toBe('zoek de fout');
  });
});

describe('hints verklappen het antwoord niet', () => {
  it('zinsbouw met een vast begin: geen volgend woord (dat verklapt de inversie)', async () => {
    const { hintFor } = await import('../src/core/items/index.js');
    const item = { type: 'order', start: 'På morgonen', tokens: ['dricker', 'Bram', 'kaffe'], answers: ['På morgonen dricker Bram kaffe.'] };
    expect(hintFor(item)).toBe(null);
    expect(hintFor({ ...item, help: 'Het werkwoord staat op de tweede plaats.' })).toBe('Het werkwoord staat op de tweede plaats.');
  });
  it('invullen: geen beginletters', async () => {
    const { hintFor } = await import('../src/core/items/index.js');
    expect(hintFor({ type: 'gap', text: 'Vi ___ (äta) pizza.', gaps: [{ answers: ['åt'] }] })).toBe(null);
  });
  it('woord vertalen: beginletters van het woord, niet het lidwoord', async () => {
    const { hintFor } = await import('../src/core/items/index.js');
    expect(hintFor({ type: 'translate', prompt: 'een ambulance', answers: ['en ambulans'] })).toBe('Het Zweedse woord begint met „am…”.');
    expect(hintFor({ type: 'translate', prompt: 'trots', answers: ['stolt'] })).toBe('Het Zweedse woord begint met „s…”.');
    // Een woord van 1–2 letters: alleen de lengte (de beginletter zou het antwoord bijna verklappen).
    expect(hintFor({ type: 'translate', prompt: 'wonen', answers: ['att bo'] })).toBe('Het Zweedse woord heeft twee letters.');
    expect(hintFor({ type: 'translate', prompt: 'eiland', answers: ['en ö'] })).toBe('Het Zweedse woord heeft één letter.');
    expect(hintFor({ type: 'translate', prompt: 'zich aankleden', answers: ['att klä på sig'] })).toBe('Het antwoord begint met „kl…”.');
    expect(hintFor({ type: 'translate', prompt: 'Ik woon in Utrecht.', answers: ['Jag bor i Utrecht.'] })).toBe('Het antwoord begint met „Jag …”.');
  });
  it('een help op oefeningniveau geldt voor elke vraag zonder eigen help', async () => {
    const { buildChapter } = await import('../src/core/content/build.js');
    const gaps = [{ answers: ['åt'] }];
    const ch = buildChapter({ chapter: 1, sections: [{ id: 's', exercises: [{ id: 'e', help: 'Regel.', items: [{ id: 1, type: 'gap', gaps }, { id: 2, type: 'gap', gaps, help: 'Eigen.' }, { id: 3, type: 'gap', gaps: [{ answers: ['a'], options: ['a', 'b'] }] }] }] }] });
    expect(ch.exercises[0].items.map((it) => it.help)).toEqual(['Regel.', 'Eigen.', undefined]);
  });
  it('anders de hint van de grammaticakaart bij het topic', async () => {
    const { buildChapter } = await import('../src/core/content/build.js');
    const cardHints = new Map([['starka-verb', 'De klinker verandert.']]);
    const ch = buildChapter({ chapter: 4, sections: [{ id: 's', exercises: [{ id: 'e', topic: 'starka-verb', items: [{ id: 1, type: 'gap', gaps: [{ answers: ['åt'] }] }, { id: 2, type: 'translate', prompt: 'Ik at.', answers: ['Jag åt.'] }] }] }] }, { cardHints });
    expect(ch.exercises[0].items.map((it) => it.help)).toEqual(['De klinker verandert.', undefined]);
  });
});

describe('woorden in een zin: vormen', () => {
  const verbs = new Map([
    ['göra', { inf: 'göra', kind: 'sterk', pres: 'gör', pret: 'gjorde', sup: 'gjort' }],
    ['jobba', { inf: 'jobba', kind: 'ar', pres: 'jobbar', pret: 'jobbade', sup: 'jobbat' }],
  ]);
  it('zet de vormen op een rij (werkwoord en zelfstandig naamwoord)', async () => {
    const { formsNote } = await import('../src/core/content/build.js');
    expect(formsNote({ sv: 'att göra' }, verbs)).toBe('Vormen van „göra”: gör (nu) · gjorde (verleden tijd) · har gjort (voltooid).');
    expect(formsNote({ sv: 'en kvart', def: 'kvarten', pl: 'kvartar' })).toBe('Vormen: en kvart · kvarten · kvartar.');
    expect(formsNote({ sv: 'duktig' })).toBe(null);
  });
  it('geeft een tip bij een regelmatig gemaakte vorm, alleen buiten de -ar-groep', async () => {
    const { formTips } = await import('../src/core/content/build.js');
    expect(formTips({ sv: 'att göra' }, 'gjort', verbs)).toEqual([{ match: ['görat', 'gört', 'görit'], tip: '„göra” is onregelmatig: het supinum (na har) is „gjort”.' }]);
    expect(formTips({ sv: 'att jobba' }, 'jobbade', verbs)).toEqual([]);
  });
});

import { alsoCorrect } from '../src/core/check/normalize.js';
describe('alsoCorrect (issue #91)', () => {
  it('toont de andere goede patronen, niet dat van de leerling', () => {
    const answers = ['Jag spelar gitarr ibland.', 'Ibland spelar jag gitarr.', 'Jag spelar ibland gitarr.'];
    expect(alsoCorrect(answers, 'jag spelar gitarr ibland')).toEqual(['Ibland spelar jag gitarr.', 'Jag spelar ibland gitarr.']);
  });
  it('slaat een patroon over als het antwoord een variant ervan is', () => {
    const answers = ['Jag tycker[ att] {den|soppan} är god.', 'Den är {väldigt |mycket |}god.'];
    expect(alsoCorrect(answers, 'Jag tycker den är god.')).toEqual(['Den är väldigt god.']);
  });
  it('geeft niets bij één patroon', () => {
    expect(alsoCorrect(['Hej då.'], 'hej då')).toEqual([]);
  });
});

import { reviewVersion } from '../src/core/items/index.js';
describe('reviewVersion (issue #97)', () => {
  const step = (n) => ({ type: 'mc', prompt: `s${n}`, options: ['a', 'b'], answer: 0 });
  const task = { id: 't', type: 'steps', explain: 'Gelukt', steps: [step(1), step(2), step(3), step(4), { type: 'free', prompt: 'vrij' }, step(5)] };
  it('houdt drie stappen in hun volgorde, zonder vrij schrijven en slotzin', () => {
    const r = reviewVersion(task, () => 0.5);
    expect(r.steps).toHaveLength(3);
    const order = r.steps.map((s) => task.steps.indexOf(s));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(r.steps.some((s) => s.type === 'free')).toBe(false);
    expect(r.explain).toBeUndefined();
    expect(r.id).toBe('t');
  });
  it('kiest andere stappen bij een ander toeval', () => {
    const a = reviewVersion(task, () => 0).steps.map((s) => s.prompt).join();
    const b = reviewVersion(task, () => 0.99).steps.map((s) => s.prompt).join();
    expect(a).not.toBe(b);
  });
  it('laat korte taken en andere vragen zoals ze zijn', () => {
    const short = { type: 'steps', steps: [step(1), step(2)] };
    expect(reviewVersion(short)).toBe(short);
    const mc = step(9);
    expect(reviewVersion(mc)).toBe(mc);
  });
});

import { matchedAnswer } from '../src/core/check/normalize.js';
describe('matchedAnswer (issue #99)', () => {
  const answers = ['Jag tycker[ att] {den|soppan} är god.', 'Den är {väldigt |mycket |}god.'];
  it('geeft de zin van de leerling, netjes geschreven', () => {
    expect(matchedAnswer(answers, 'jag tycker den är god')).toBe('Jag tycker den är god.');
    expect(matchedAnswer(answers, 'den är god')).toBe('Den är god.');
  });
  it('null als het antwoord onder geen patroon valt', () => {
    expect(matchedAnswer(answers, 'jag tycker den')).toBe(null);
  });
});
