import { describe, it, expect } from 'vitest';
import { normalize, expand, variants, displayAnswer } from '../src/core/check/normalize.js';
import { diagnose } from '../src/core/check/diagnose.js';
import { gradeText, gradeMulti, gradeMatch, gradeDialogue, gradeOrder, clockSpec } from '../src/core/check/grade.js';
import { swedishTime } from '../src/core/check/clock.js';
import { markdown } from '../src/ui/md.js';

describe('normalize', () => {
  it('ignores capitals, punctuation and spaces', () => {
    expect(normalize('  Jag  heter Bram! ')).toBe('jag heter bram');
    expect(normalize('Nej, jag talar inte finska.')).toBe('nej jag talar inte finska');
  });
  it('keeps å, ä and ö', () => expect(normalize('ÄPPLET')).toBe('äpplet'));
  it('treats i dag/idag, sade/sa and lade/la as equal', () => {
    expect(normalize('I dag jobbar jag')).toBe(normalize('Idag jobbar jag'));
    expect(normalize('Vi ses i morgon!')).toBe(normalize('Vi ses imorgon'));
    expect(normalize('Hon sade nej')).toBe(normalize('Hon sa nej'));
    expect(normalize('Vi lade ned företaget')).toBe(normalize('Vi la ner företaget'));
    expect(normalize('nedan')).toBe('nedan');
    expect(normalize('Han lade boken där')).toBe(normalize('Han la boken där'));
    expect(normalize('i dagens tidning')).toBe('i dagens tidning');
    expect(gradeText('I går var jag sjuk.', { answers: ['Igår var jag sjuk.'] }).correct).toBe(true);
  });
});

describe('expand', () => {
  it('optional and choice', () => {
    expect(expand('[Nej, ]han {talar|pratar}').sort()).toEqual(['Nej, han pratar', 'Nej, han talar', 'han pratar', 'han talar']);
  });
  it('shows the most complete variant', () => expect(displayAnswer(['[Nej, ]han kommer.'])).toBe('Nej, han kommer.'));
});

describe('diagnose', () => {
  const d = (input, answers, ctx) => diagnose(normalize(input), variants(answers), ctx);
  it('recognises a mistake in å/ä/ö', () => expect(d('ar', ['är']).kind).toBe('diacritic'));
  it('recognises word order (V2)', () => expect(d('Idag Fleur jobbar hemma', ['Idag jobbar Fleur hemma']).kind).toBe('order'));
  it('gives a question tip for the topic vragen', () => expect(d('du talar svenska', ['talar du svenska'], { topic: 'vragen' }).tip).toMatch(/vraag/));
  it('recognises the wrong place of inte', () => expect(d('jag inte talar finska', ['jag talar inte finska']).kind).toBe('inte'));
  it('recognises a wrong ending', () => expect(d('köpar', ['köper']).kind).toBe('ending'));
  it('recognises an en/ett ending', () => expect(d('huset', ['husen']).kind).toBe('gender'));
  it('recognises an en/ett article', () => expect(d('en hus', ['ett hus']).kind).toBe('gender'));
  it('recognises a forgotten article', () => expect(d('bil', ['en bil']).kind).toBe('article'));
  it('recognises a missing word in a sentence', () => expect(d('jag talar finska', ['jag talar inte finska']).kind).toBe('missing'));
  it('recognises a spelling mistake', () => expect(d('tidnig', ['tidning']).kind).toBe('spelling'));
  it('a missing ending is not a spelling mistake', () => expect(d('huse', ['huset']).kind).not.toBe('spelling'));
  it('recognises är + supine (ik ben gegaan)', () => expect(d('Vi är åkt till Gotland', ['Vi har åkt till Gotland']).kind).toBe('auxiliary'));
  it('recognises var + supine (ik was geweest)', () => expect(d('Hon var varit sjuk', ['Hon hade varit sjuk']).tip).toMatch(/hade/));
  it('är with an adjective is not an auxiliary mistake', () => expect(d('Jag är trött', ['Jag var trött'])?.kind).not.toBe('auxiliary'));
  it('gives nothing for a completely different answer', () => expect(d('hund', ['katt'])).toBeNull());
});

describe('gradeText', () => {
  it('names with och are allowed in both orders', () => {
    const spec = { answers: ['Fleur och Bram bor i Västerås nu.'] };
    expect(gradeText('Bram och Fleur bor i Västerås nu.', spec).correct).toBe(true);
    expect(gradeText('Nu bor Bram och Fleur i Västerås.', spec).correct).toBe(true);
    expect(gradeText('Bram och Fleur i Västerås bor nu.', spec).correct).toBe(false);
  });
  it('time phrase before an adverb such as tillsammans: not a mistake, but a tip', () => {
    const spec = { answers: ['På kvällen lagar Fleur och Bram middag tillsammans.'] };
    const mid = gradeText('Fleur och Bram lagar middag på kvällen tillsammans.', spec);
    expect(mid.correct).toBe(false);
    expect(mid.retry).toBe(true);
    expect(gradeText('Fleur och Bram lagar middag tillsammans på kvällen.', spec).correct).toBe(true);
    expect(gradeText('Fleur och Bram på kvällen lagar middag tillsammans.', spec).correct).toBe(false);
  });
  it('jag och a name is also allowed the other way round', () => {
    const spec = { answers: ['Jag och Bram ska äta ute.'] };
    expect(gradeText('Bram och jag ska äta ute.', spec).correct).toBe(true);
  });
  it('error rule with retry: not a mistake, but another attempt', () => {
    const spec = { answers: ['Det regnar, så vi stannar inne.'], feedback: [{ contains: 'så stannar vi', retry: true, tip: 'Goed Zweeds, maar oefen hier de gewone volgorde.' }] };
    const r = gradeText('Det regnar, så stannar vi inne.', spec);
    expect(r.correct).toBe(false);
    expect(r.retry).toBe(true);
    expect(gradeText('Det regnar, så vi stannar inne.', spec).correct).toBe(true);
  });
  it('a real error rule goes before a retry rule', () => {
    const spec = { answers: ['Jag vet att han aldrig kommer för sent.'], feedback: [{ contains: 'försent', retry: true, tip: 'twee woorden' }, { contains: 'kommer aldrig', tip: 'bijzin' }] };
    expect(gradeText('Jag vet att han kommer aldrig försent.', spec).tip).toBe('bijzin');
  });
  it('an error rule also applies when only å/ä/ö is wrong, and then names both points', () => {
    const spec = { answers: ['Fleur läser {inte någon|ingen} bok.'], feedback: [{ match: 'Fleur läser inte en bok', retry: true, tip: 'Gewoner is ingen bok.' }] };
    const r = gradeText('Fleur laser inte en bok', spec);
    expect(r).toMatchObject({ correct: false, kind: 'feedback' });
    expect(r.retry).toBeUndefined();
    expect(r.tip).toBe('Gewoner is ingen bok. Let op de puntjes en het rondje: in „laser” hoort een „ä”, geen „a”.');
    expect(gradeText('Fleur läser inte en bok', spec)).toMatchObject({ retry: true, tip: 'Gewoner is ingen bok.' });
    expect(gradeText('Fleur laser ingen bok', spec).kind).toBe('diacritic');
  });
  it('accepts variants', () => {
    expect(gradeText('nej vi pratar inte finska', { answers: ['[Nej, ]vi {talar|pratar} inte finska.'] }).correct).toBe(true);
  });
  it('uses its own feedback before the general analysis', () => {
    const r = gradeText('läsar', { answers: ['läser'], feedback: [{ match: 'läsar', tip: 'groep 2' }] });
    expect(r).toMatchObject({ correct: false, kind: 'feedback', tip: 'groep 2' });
  });
  it('reports empty input', () => expect(gradeText(' ', { answers: ['x'] }).empty).toBe(true));
});

describe('other item types', () => {
  it('multi with a partial-score tip', () => {
    expect(gradeMulti([0, 1], { answers: [0, 2] }).tip).toMatch(/1 van je keuzes is niet goed en je mist er nog 1/);
    expect(gradeMulti([2, 0], { answers: [0, 2] }).correct).toBe(true);
  });
  it('match', () => {
    expect(gradeMatch([0, 1], { pairs: [[1, 2], [3, 4]] }).correct).toBe(true);
    expect(gradeMatch([1, 0], { pairs: [[1, 2], [3, 4]] }).fields).toEqual([false, false]);
  });
  it('dialogue', () => expect(gradeDialogue([0, 2, 1], {}).tip).toMatch(/regel 2/));
  it('order with a fixed start', () => {
    const item = { start: 'Idag', tokens: ['jobbar', 'jag'], answers: ['Idag jobbar jag.'] };
    expect(gradeOrder(['jobbar', 'jag'], item).correct).toBe(true);
    expect(gradeOrder(['jag', 'jobbar'], item).kind).toBe('order');
  });
});

describe('clock', () => {
  it.each([
    ['07:30', 'halv åtta'], ['08:55', 'fem i nio'], ['03:15', 'kvart över tre'], ['06:40', 'tjugo i sju'],
    ['09:00', 'nio'], ['01:35', 'fem över halv två'], ['04:25', 'fem i halv fem'], ['12:30', 'halv ett'], ['13:00', 'ett'],
  ])('%s → %s', (t, s) => expect(swedishTime(t)[0]).toBe(s));
  it('accepts with and without "klockan är"', () => {
    const spec = clockSpec({ time: '07:30' });
    expect(gradeText('Klockan är halv åtta.', spec).correct).toBe(true);
    expect(gradeText('halv åtta', spec).correct).toBe(true);
  });
  it('gives a tip for halv + the wrong hour', () => {
    expect(gradeText('halv sju', clockSpec({ time: '07:30' })).kind).toBe('feedback');
  });
});

describe('markdown', () => {
  it('escapes html', () => expect(markdown('<b>x</b>')).not.toContain('<b>'));
  it('tables', () => expect(markdown('| a | b |\n|---|---|\n| 1 | 2 |')).toContain('<td>1</td>'));
  it('strikethrough, also inside italics', () => {
    expect(markdown('niet: *~~Igår har jag köpt~~*')).toContain('<em><del>Igår har jag köpt</del></em>');
    expect(markdown('niet: *~~Igår har jag köpt~~*')).not.toContain('~~');
  });
});

describe('time phrase at the front or at the end', () => {
  const spec = { answers: ['{På kvällen|På kvällarna} tittar Bram på {tv|teve}.'] };
  it('accepts the time phrase at the end, with a remark', () => {
    const r = gradeText('Bram tittar på tv på kvällen.', spec);
    expect(r).toMatchObject({ correct: true, moved: true });
    expect(r.note).toContain('På kvällen tittar Bram på tv.');
  });
  it('accepts the time phrase at the front when the model has it at the end', () => {
    expect(gradeText('I dag har jag inte tid.', { answers: ['Jag har inte tid idag.'] }).correct).toBe(true);
    expect(gradeText('På lördag åker vi till Göteborg.', { answers: ['Vi åker till Göteborg på lördag.'] }).correct).toBe(true);
  });
  it('keeps "inte" in its place', () => {
    const s = { answers: ['På kvällen tittar Bram inte på tv.'] };
    expect(gradeText('Bram tittar inte på tv på kvällen', s).correct).toBe(true);
    expect(gradeText('Bram inte tittar på tv på kvällen', s).correct).toBe(false);
  });
  it('no forgotten inversion and no other parts of the sentence at the front', () => {
    expect(gradeText('I dag jag har inte tid', { answers: ['Jag har inte tid idag.'] }).correct).toBe(false);
    expect(gradeText('På bussen väntar jag', { answers: ['Jag väntar på bussen.'] }).correct).toBe(false);
    expect(gradeText('På tv tittar Bram på kvällen', spec).correct).toBe(false);
  });
  it('leaves compound sentences alone', () => {
    expect(gradeText('Jag vet att han kommer på måndag på måndag', { answers: ['Jag vet att han kommer på måndag.'] }).correct).toBe(false);
    expect(gradeText('På måndag vet jag att han kommer', { answers: ['Jag vet att han kommer på måndag.'] }).correct).toBe(false);
  });
  it('only the real subject, no word salad (chapter 30: "Om tio år kommer robotar[ att] vara …")', () => {
    const s = { answers: ['Om tio år kommer robotar [att ]{vara|utgöra} en självklar del {av|i} vården.'] };
    expect(gradeText('Robotar kommer vara en självklar del av vården om tio år', s).correct).toBe(true);
    expect(gradeText('Robotar kommer att vara en självklar del av vården om tio år', s).correct).toBe(true);
    expect(gradeText('Robotar vara kommer en självklar del av vården om tio år', s).correct).toBe(false);
    expect(gradeText('Robotar att kommer vara en självklar del av vården om tio år', s).correct).toBe(false);
    const back = { answers: ['Robotar kommer [att ]vara en självklar del av vården om tio år.'] };
    expect(gradeText('Om tio år kommer robotar vara en självklar del av vården', back).correct).toBe(true);
    expect(gradeText('Om tio år vara robotar kommer en självklar del av vården', back).correct).toBe(false);
  });
  it('subject of more than one word', () => {
    const s = { answers: ['Idag läser min bror tidningen.'] };
    expect(gradeText('Min bror läser tidningen idag', s).correct).toBe(true);
    expect(gradeText('Min läser bror tidningen idag', s).correct).toBe(false);
    expect(gradeText('Min bror tidningen läser idag', s).correct).toBe(false);
    expect(gradeText('På lördag kommer de flesta gästerna', { answers: ['De flesta gästerna kommer på lördag.'] }).correct).toBe(true);
  });
  it('subject with "och", a possessive pronoun or a genitive', () => {
    const both = (a, b) => {
      expect(gradeText(a, { answers: [b] })).toMatchObject({ correct: true, moved: true });
      expect(gradeText(b, { answers: [a] })).toMatchObject({ correct: true, moved: true });
    };
    both('Fleur och Bram tittar på tv på kvällen.', 'På kvällen tittar Fleur och Bram på tv.');
    both('Erik och jag springer på lördag.', 'På lördag springer Erik och jag.');
    both('Jag och Erik springer på lördag.', 'På lördag springer jag och Erik.');
    both('Min syster kommer i morgon.', 'I morgon kommer min syster.');
    both('Mina föräldrar flyttade förra året.', 'Förra året flyttade mina föräldrar.');
    both('Olles fru kommer idag.', 'Idag kommer Olles fru.');
    both('Bram och hans fru åker till Gotland i sommar.', 'I sommar åker Bram och hans fru till Gotland.');
    both('Min syster och hennes man kommer på fredag.', 'På fredag kommer min syster och hennes man.');
    // No word salad.
    expect(gradeText('Olles kommer fru idag', { answers: ['Idag kommer Olles fru.'] }).correct).toBe(false);
    expect(gradeText('Idag fru Olles kommer', { answers: ['Olles fru kommer idag.'] }).correct).toBe(false);
    expect(gradeText('Fleur och tittar Bram på tv på kvällen', { answers: ['På kvällen tittar Fleur och Bram på tv.'] }).correct).toBe(false);
    expect(gradeText('Nils fotboll spelar nu', { answers: ['Nu spelar Nils fotboll.'] }).correct).toBe(false);
    expect(gradeText('Nils spelar fotboll nu', { answers: ['Nu spelar Nils fotboll.'] }).correct).toBe(true);
  });
  it('cases from the content: var, numerals, till', () => {
    const ok = (a, b) => expect(gradeText(a, { answers: [b] }).correct).toBe(true);
    const no = (a, b) => expect(gradeText(a, { answers: [b] }).correct).toBe(false);
    ok('Det var soligt på lördagen', 'På lördagen var det soligt.');
    ok('I trettio år har hon bott i huset', 'Hon har bott i huset i trettio år.');
    ok('Till den 15 maj behöver du inte vänta', 'Du behöver inte vänta till den 15 maj.');
    no('Till torsdag kan du ringa Karin från måndag', 'Du kan ringa Karin från måndag till torsdag.');
    no('Till torsdag kan du ringa Karin måndag', 'Du kan ringa Karin måndag till torsdag.');
    no('Till 1177 ringde han först', 'Han ringde till 1177 först.');
    // Two verbs with "och" are not a subject with "och".
    no('Jag och äter duschar frukost på morgonen', 'På morgonen duschar jag och äter frukost.');
  });
  it('does not take the time phrase out of a subordinate clause (chapter 15 zdmz: dit)', () => {
    const s = { answers: ['Jag {ska åka|åker} till Gotland, dit mina föräldrar flyttade {förra året|i fjol}.'] };
    expect(gradeText('Jag åker till Gotland, dit mina föräldrar flyttade förra året', s).correct).toBe(true);
    expect(gradeText('Förra året åker jag till Gotland, dit mina föräldrar flyttade', s).correct).toBe(false);
    expect(gradeText('I fjol åker jag till Gotland dit mina föräldrar flyttade', s).correct).toBe(false);
    // Also without a comma: dit, där, vars, när etc. start a subordinate clause.
    for (const w of ['dit', 'där', 'vars', 'när', 'som', 'medan', 'innan', 'tills', 'fastän']) {
      expect(gradeText(`Igår ser jag huset ${w} hon bor`, { answers: [`Jag ser huset ${w} hon bor igår.`] }).correct).toBe(false);
    }
    // At the end dit/där is a place phrase: then it is allowed.
    expect(gradeText('Imorgon åker vi dit', { answers: ['Vi åker dit imorgon.'] }).correct).toBe(true);
    expect(gradeText('Vi har bott där i tre år', { answers: ['I tre år har vi bott där.'] }).correct).toBe(true);
    expect(gradeText('Idag stannar jag hemma så att jag kan vila', { answers: ['Jag stannar hemma så att jag kan vila idag.'] }).correct).toBe(false);
  });
  it('the time phrase does not swallow a verb or subject and does not leave a preposition behind', () => {
    const s = { answers: ['Varje kväll tittar Bram på tv.'] };
    expect(gradeText('Bram tittar på tv varje kväll', s).correct).toBe(true);
    expect(gradeText('Tv på varje kväll tittar Bram', s).correct).toBe(false);
    expect(gradeText('På Bram tv varje kväll tittar', s).correct).toBe(false);
    expect(gradeText('Ett år har de bott i Västerås i nästan', { answers: ['De har bott i Västerås i nästan ett år.'] }).correct).toBe(false);
    expect(gradeText('I nästan ett år har de bott i Västerås', { answers: ['De har bott i Västerås i nästan ett år.'] }).correct).toBe(true);
    expect(gradeText('Igår har jag haft feber sen', { answers: ['Jag har haft feber sen igår.'] }).correct).toBe(false);
    expect(gradeText('På middag blev jag bjuden', { answers: ['Jag blev bjuden på middag.'] }).correct).toBe(false);
    expect(gradeText('På fredagar slutar Bram klockan tre', { answers: ['Bram slutar klockan tre på fredagar.'] }).correct).toBe(true);
  });
  it('questions and subordinate clauses without att stay as they are', () => {
    expect(gradeText('Nu bor var ni', { answers: ['Var bor ni nu?'] }).correct).toBe(false);
    expect(gradeText('Idag Fleur jobbar hemma', { answers: ['Jobbar Fleur hemma idag?'] }).correct).toBe(false);
    expect(gradeText('Imorgon tror jag Olle kommer', { answers: ['Jag tror Olle kommer imorgon.'] }).correct).toBe(false);
    expect(gradeText('På torsdag hoppas jag jag mår bättre', { answers: ['Jag hoppas jag mår bättre på torsdag.'] }).correct).toBe(false);
  });
  it('a comma in the answer: no moving', () => {
    expect(gradeText('På måndag ringer jag dig, om jag hinner', { answers: ['Jag ringer dig, om jag hinner på måndag.'] }).correct).toBe(false);
  });
  it('recorded mistakes go first', () => {
    const s = { answers: ['På kvällen tittar Bram på tv.'], feedback: [{ match: ['Bram tittar på tv på kvällen'], tip: 'Begin met de tijdsbepaling.' }] };
    expect(gradeText('Bram tittar på tv på kvällen', s)).toMatchObject({ correct: false, tip: 'Begin met de tijdsbepaling.' });
  });
});

describe('fixed order (fixedOrder)', () => {
  const spec = { answers: ['På kvällen tittar Bram på tv.'] };
  it('another right order: not a mistake, but follow the instruction', () => {
    const r = gradeText('Bram tittar på tv på kvällen', spec, { fixedOrder: true });
    expect(r).toMatchObject({ correct: false, retry: true });
    expect(r.tip).toContain('tijdsbepaling');
    expect(gradeText('Bram tittar på tv på kvällen', { ...spec, fixedOrder: true })).toMatchObject({ retry: true });
  });
  it('the requested order stays right', () => {
    expect(gradeText('På kvällen tittar Bram på tv', spec, { fixedOrder: true }).correct).toBe(true);
  });
  it('instruction starts with the subject: tip without „begin met de tijdsbepaling”', () => {
    // As in chapter 1 v2-kiezen-maken: „Schrijf de zin, beginnend met Jag”.
    const s = { answers: ['Jag dricker kaffe {idag|i dag}.'] };
    const r = gradeText('Idag dricker jag kaffe', s, { fixedOrder: true });
    expect(r).toMatchObject({ correct: false, retry: true, kind: 'order' });
    expect(r.tip).toContain('begin de zin zoals gevraagd');
    expect(r.tip).not.toContain('met de tijdsbepaling');
    const r2 = gradeText('På kvällen läser Wilma en bok', { answers: ['Wilma läser en bok på kvällen.'], fixedOrder: true });
    expect(r2.tip).toContain('begin de zin zoals gevraagd');
  });
  it('instruction starts with the time phrase: the existing tip', () => {
    const r = gradeText('Wilma läser en bok på kvällen', { answers: ['På kvällen läser Wilma en bok.'] }, { fixedOrder: true });
    expect(r).toMatchObject({ correct: false, retry: true });
    expect(r.tip).toContain('begin de zin met de tijdsbepaling');
  });
  it('without a fixed order it stays right both ways', () => {
    expect(gradeText('Idag dricker jag kaffe', { answers: ['Jag dricker kaffe idag.'] }).correct).toBe(true);
    expect(gradeText('Jag dricker kaffe idag', { answers: ['Idag dricker jag kaffe.'] }).correct).toBe(true);
  });
});

describe('word list: plural and example sentence', async () => {
  const { vocabExercises, exampleGap } = await import('../src/core/content/build.js');
  const vocab = [
    { sv: 'en buss', nl: 'een bus', def: 'bussen', pl: 'bussar', ex: 'Jag tar **bussen** till jobbet.', exNl: 'Ik neem de bus naar mijn werk.' },
    { sv: 'ett hus', nl: 'een huis', def: 'huset', pl: 'hus' },
    { sv: 'att springa', nl: 'rennen', ex: 'Hon **springer** varje morgon.', exNl: 'Zij rent elke ochtend.' },
  ];
  const exs = vocabExercises(vocab, 1, { pluralTopic: 'plural' });
  const byId = Object.fromEntries(exs.map((e) => [e.id, e]));
  it('makes a plural exercise with tips', () => {
    const it0 = byId['woorden-meervoud'].items[0];
    expect(byId['woorden-meervoud'].topic).toBe('plural');
    expect(gradeText('bussar', it0.gaps[0]).correct).toBe(true);
    expect(gradeText('bussen', it0.gaps[0]).tip).toContain('bepaalde vorm');
    expect(gradeText('buss', it0.gaps[0]).tip).toContain('enkelvoud');
  });
  it('"hus" stays right when the plural is the same as the singular', () => {
    const it1 = byId['woorden-meervoud'].items[1];
    expect(gradeText('hus', it1.gaps[0]).correct).toBe(true);
  });
  it('makes gap sentences from the example sentences', () => {
    const items = byId['woorden-in-zin'].items;
    expect(items.map((i) => i.text)).toEqual(['Jag tar ___ till jobbet.', 'Hon ___ varje morgon.']);
    expect(gradeText('springer', items[1].gaps[0]).correct).toBe(true);
  });
  it('long lists get rounds', () => expect(byId['woorden-sv-nl'].roundSize).toBe(10));
  it('tip for the definite plural', () => {
    const v = [{ sv: 'en bil', nl: 'een auto', def: 'bilen', pl: 'bilar', plDef: 'bilarna' }];
    const it0 = vocabExercises(v, 1).find((e) => e.id === 'woorden-meervoud').items[0];
    expect(gradeText('bilarna', it0.gaps[0]).tip).toContain('bepaalde vorm meervoud');
  });
  it('removes all Dutch articles in the task', () => {
    const v = [{ sv: 'en granne', nl: 'een buurman, een buurvrouw', def: 'grannen', pl: 'grannar' }];
    const it0 = vocabExercises(v, 1).find((e) => e.id === 'woorden-meervoud').items[0];
    expect(it0.text).toBe('en granne (buurman) → meervoud: ___');
  });
  it('nl→sv: tip for the definite form, and words without an article (mass)', () => {
    const v = [
      { sv: 'en bil', nl: 'een auto', def: 'bilen' },
      { sv: 'en feber', nl: 'de koorts', def: 'febern', mass: true },
    ];
    const items = vocabExercises(v, 1).find((e) => e.id === 'woorden-nl-sv').items;
    expect(gradeText('bilen', items[0]).tip).toContain('bepaalde vorm');
    expect(gradeText('bil', items[0]).tip).toContain('lidwoord');
    expect(gradeText('febern', items[1]).correct).toBe(true);
    expect(gradeText('feber', items[1]).correct).toBe(true);
    expect(gradeText('en feber', items[1]).correct).toBe(true);
    expect(items[1].explain).toContain('en-woord');
  });
  it('nl→sv: for „het weer” "vädret" is right too', () => {
    const v = [{ sv: 'ett väder', nl: 'het weer', def: 'vädret', mass: true }, { sv: 'en bror', nl: 'een broer', def: ['brodern', 'brorn'] }];
    const ex = vocabExercises(v, 1);
    const items = ex.find((e) => e.id === 'woorden-nl-sv').items;
    expect(gradeText('vädret', items[0]).correct).toBe(true);
    expect(gradeText('väder', items[0]).correct).toBe(true);
    expect(gradeText('brorn', items[1]).tip).toContain('bepaalde vorm');
    const step = ex.find((e) => e.id === 'woorden-en-ett').items[1].steps[1];
    expect(gradeText('brorn', step.gaps[0]).correct).toBe(true);
  });
  it('from chapter 7 the review skips the definite form of regular words, not of exceptions', () => {
    const v = [['en bil', 'bilen'], ['en flicka', 'flickan'], ['ett hus', 'huset'], ['ett äpple', 'äpplet'], ['ett knä', ['knät', 'knäet']],
      ['en nyckel', 'nyckeln'], ['ett fönster', 'fönstret'], ['ett rum', 'rummet'], ['ett museum', 'museet'], ['en examen', 'examen']]
      .map(([sv, def]) => ({ sv, nl: `een ${sv}`, def }));
    const skipped = (ch) => vocabExercises(v, ch).find((e) => e.id === 'woorden-en-ett').items.filter((i) => i.lastResort).map((i) => i.id);
    expect(skipped(6)).toEqual([]);
    expect(skipped(7)).toEqual(['en bil', 'en flicka', 'ett hus', 'ett äpple', 'ett knä']);
  });
  it('from chapter 7 the review skips the plural of -a, -ing and -are, not of other words', () => {
    const v = [['en flicka', 'flickor'], ['en tidning', 'tidningar'], ['en lärare', 'lärare'], ['en sten', 'stenar'], ['en grad', 'grader'],
      ['ett hus', 'hus'], ['ett äpple', 'äpplen'], ['ett schema', 'scheman'], ['en kollega', 'kolleger']]
      .map(([sv, pl]) => ({ sv, nl: `een ${sv}`, pl }));
    const skipped = (ch) => vocabExercises(v, ch).find((e) => e.id === 'woorden-meervoud').items.filter((i) => i.lastResort).map((i) => i.id);
    expect(skipped(6)).toEqual([]);
    expect(skipped(7)).toEqual(['en flicka', 'en tidning', 'en lärare']);
  });
  it('def may be a list (knät or knäet)', () => {
    const knä = { sv: 'ett knä', nl: 'een knie', def: ['knät', 'knäet'], pl: 'knän' };
    const byKnä = Object.fromEntries(vocabExercises([knä], 1).map((e) => [e.id, e]));
    const step = byKnä['woorden-en-ett'].items[0].steps[1].gaps[0];
    expect(gradeText('knät', step).correct).toBe(true);
    expect(gradeText('knäet', step).correct).toBe(true);
    expect(gradeText('knäet', byKnä['woorden-meervoud'].items[0].gaps[0]).tip).toContain('bepaalde vorm');
  });
  it('an example sentence must have exactly one bold part', () => {
    expect(exampleGap('Jag **tar** **bussen**.')).toBe(null);
    expect(exampleGap('Geen vet')).toBe(null);
  });
});

describe('mix and test: not only vocabulary', async () => {
  const { balancedSample } = await import('../src/app/content.js');
  const { shuffle } = await import('../src/core/content/build.js');
  const entries = [
    ...Array.from({ length: 90 }, (_, i) => ({ ex: { generated: true }, i })),
    ...Array.from({ length: 30 }, (_, i) => ({ ex: {}, i: 100 + i })),
  ];
  it('at most a third generated word questions', () => {
    const s = balancedSample(entries, 20, shuffle);
    expect(s).toHaveLength(20);
    expect(s.filter((e) => e.ex.generated).length).toBeLessThanOrEqual(6);
  });
  it('fills up with word questions when there are too few other questions', () => {
    const s = balancedSample(entries.filter((e) => e.ex.generated || e.i < 105), 20, shuffle);
    expect(s).toHaveLength(20);
  });
});

describe('free writing: help without a verdict', () => {
  it('lists the word count and the helper words', async () => {
    const { freeHelp } = await import('../src/core/check/grade.js');
    expect(freeHelp({ minWords: 25, require: [{ word: 'heter', label: 'Je vertelt hoe je heet' }, { any: ['bor', 'bodde'] }] }))
      .toEqual(['Ongeveer 25 woorden', 'Je vertelt hoe je heet', 'Gebruik „bor”']);
    expect(freeHelp({})).toEqual([]);
  });
});

describe('case-sensitive (issue #11)', () => {
  const spec = { answers: ['Vi ses på måndag.'], caseSensitive: true };
  it('the small letter of the word tiles at the start does not count', () => {
    expect(gradeText('vi ses på måndag', spec).correct).toBe(true);
    expect(gradeText('Vi ses på måndag.', spec).correct).toBe(true);
  });
  it('a capital in the middle of the sentence does count', () => {
    expect(gradeText('vi ses på Måndag', spec).correct).toBe(false);
  });
});
