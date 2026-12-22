// Controleert alle oefenstof: structuur, en dat de nakijker de eigen antwoorden accepteert
// en de vastgelegde foute antwoorden afwijst.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';
import { buildCourse } from '../src/core/content/build.js';
import { validateChapter, WRITING_STEPS } from '../src/core/content/validate.js';
import { practiceEntries } from '../src/app/content.js';
import { gradeText, gradeOrder, clockSpec } from '../src/core/check/grade.js';
import { expand, normalize } from '../src/core/check/normalize.js';
import { LINE, words } from '../scripts/difficulty-report.mjs';
import { answerTiles, isSentence, setKnownWords, tileStart } from '../src/ui/items/tiles.js';
import { knownWords } from '../src/core/content/known-words.js';
import { hintFor } from '../src/core/items/index.js';

const root = path.resolve(import.meta.dirname, '..', 'content');
const index = yaml.load(fs.readFileSync(path.join(root, 'index.yaml'), 'utf8'));
const files = fs.readdirSync(path.join(root, 'chapters')).filter((f) => f.endsWith('.yaml'));
const raw = files.map((f) => ({ file: f, data: yaml.load(fs.readFileSync(path.join(root, 'chapters', f), 'utf8')) }));
const verbList = yaml.load(fs.readFileSync(path.join(root, 'verbs.yaml'), 'utf8')).verbs;
const course = buildCourse(index, raw.map((r) => r.data), verbList).filter((c) => c.available);

function textSpecs(item) {
  switch (item.type) {
    case 'gap': return item.gaps.filter((g) => !g.options);
    case 'translate': return [item];
    case 'transform': return [item];
    case 'listen': return item.options ? [] : [{ ...item, answers: item.answers ?? [item.say] }];
    case 'table': return item.rows.flat().filter((c) => c && typeof c === 'object');
    case 'clock': return [clockSpec(item)];
    case 'truefalse': return item.correction ? [item.correction] : [];
    case 'findError': return [item];
    case 'steps': return item.steps.flatMap(textSpecs);
    default: return [];
  }
}
const allTopics = course.flatMap((c) => c.grammar.map((g) => g.id));
const allItems = (ex) => ex.items.flatMap((i) => (i.type === 'steps' ? [i, ...i.steps] : [i]));

it.runIf(index.levels)('elk hoofdstuk in index.yaml heeft een bekend niveau', () => {
  const ids = new Set(index.levels.map((l) => l.id));
  for (const c of index.chapters) expect(ids.has(c.level), `hoofdstuk ${c.chapter}`).toBe(true);
});

it('sorteren: elke categorie wordt gebruikt', () => {
  for (const ch of course) for (const ex of ch.exercises) for (const item of ex.items.filter((i) => i.type === 'sort')) {
    item.categories.forEach((_, c) => expect(item.items.some((x) => x.cat === c), `${ex.id}: categorie ${c}`).toBe(true));
  }
});

it('een hint verklapt het antwoord niet (behalve wat al in de vraag staat)', () => {
  // Zweedse woorden in een hint staan cursief, vet of tussen „”; de rest is Nederlands.
  const wordsOf = (t) => new Set(normalize(t ?? '').split(/[^\p{L}]+/u).filter(Boolean));
  const swedish = (h) => (h.match(/\*[^*]+\*|„[^”]*”/g) ?? []).join(' ').replace(/[*„”]/g, ' ');
  const bad = [];
  for (const ch of course) for (const ex of ch.exercises) for (const item of allItems(ex)) {
    const hint = hintFor(item);
    if (!hint) continue;
    const answers = item.type === 'gap' ? item.gaps.filter((g) => !g.options).flatMap((g) => g.answers)
      : item.type === 'translate' ? item.answers : [];
    const inHint = wordsOf(swedish(hint));
    const shown = wordsOf(`${item.text ?? ''} ${item.prompt ?? ''}`);
    for (const a of answers.flatMap((x) => expand(x))) {
      const w = normalize(a);
      if (!/\s/.test(w) && inHint.has(w) && !shown.has(w)) bad.push(`hoofdstuk ${ch.chapter} / ${ex.id} / ${item.id}: de hint bevat het antwoord „${a}”`);
    }
  }
  expect(bad).toEqual([]);
});

it('elk bestand hoort bij een hoofdstuk uit index.yaml', () => {
  const known = new Set(index.chapters.map((c) => c.chapter));
  for (const r of raw) expect(known.has(r.data.chapter), r.file).toBe(true);
});

it('een woord in meer hoofdstukken heeft overal dezelfde vertaling en vormen', () => {
  const first = new Map();
  for (const ch of course) for (const v of ch.vocab ?? []) {
    const key = v.sv.toLowerCase();
    const sig = JSON.stringify([v.nl, v.def ?? null, v.pl ?? null]);
    if (!first.has(key)) first.set(key, { ch: ch.chapter, sig });
    else if (first.get(key).sig !== sig) {
      // Een bewust andere betekenis mag, maar dan met dezelfde vormen.
      const [, def, pl] = JSON.parse(first.get(key).sig);
      expect([v.def ?? null, v.pl ?? null], `${v.sv}: hoofdstuk ${first.get(key).ch} en ${ch.chapter}`).toEqual([def, pl]);
    }
  }
});

it('de vertaling van een woord verklapt het Zweeds niet (dat hoort in note)', () => {
  // De vertaling is de vraag bij „Hoe zeg je het in het Zweeds?” en de goede keuze bij „Wat betekent het?”.
  const bare = (s) => s.toLowerCase().replace(/^(en|ett|att) /, '');
  const leaks = [];
  for (const ch of course) for (const v of ch.vocab ?? []) {
    const nl = v.nl.toLowerCase();
    const inParens = (nl.match(/\([^)]*\)/g) ?? []).join(' ');
    const has = (text, w) => new RegExp(`(^|[^a-zåäöéü])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-zåäöéü])`).test(text);
    // Een leenwoord (café, podcast) mag; Zweeds tussen haakjes, na = of met å/ä/ö (niet de trema in coöperatie) niet.
    if (/=|[åä]|(^|[^aeiou])ö/.test(nl) || [v.sv, ...(v.alt ?? [])].some((a) => has(inParens, bare(a)))) leaks.push(`H${ch.chapter} ${v.sv}: ${v.nl}`);
  }
  expect(leaks).toEqual([]);
});

for (const ch of course) {
  describe(`hoofdstuk ${ch.chapter}`, () => {
    it('grammatica-id’s zijn uniek over de hele cursus', () => {
      for (const g of ch.grammar) expect(allTopics.filter((t) => t === g.id).length, g.id).toBe(1);
    });

    it('heeft een geldige structuur', () => expect(validateChapter(ch, allTopics)).toEqual([]));

    it('accepteert alle eigen antwoorden', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex)) for (const spec of textSpecs(item)) {
        for (const a of spec.answers) for (const v of expand(a)) {
          expect(gradeText(v, spec).correct, `${ex.id}: "${v}"`).toBe(true);
          expect(v.includes('|') || v.includes('{') || v.includes('['), `${ex.id}: patroon niet goed uitgeklapt: "${v}"`).toBe(false);
        }
      }
    });

    it('met woordtegels is het eerste antwoord te leggen en goed', () => {
      setKnownWords(...knownWords(course));
      for (const ex of ch.exercises) for (const item of allItems(ex)) for (const spec of textSpecs(item)) {
        if (!spec.answers || !isSentence(spec.answers)) continue;
        const { start, body } = tileStart(spec);
        const line = [start, ...answerTiles(body)].filter(Boolean).join(' ');
        expect(gradeText(line, spec).correct, `${ex.id} ${item.id ?? ''}: tegels „${line}”`).toBe(true);
      }
    });

    it('wijst alle vastgelegde fouten af', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex)) for (const spec of textSpecs(item)) {
        for (const f of spec.feedback ?? []) for (const m of [].concat(f.match ?? [])) for (const v of expand(m)) {
          expect(gradeText(v, spec).correct, `${ex.id}: fout "${v}" wordt goed gerekend`).toBe(false);
          expect(f.tip, `${ex.id}: lege tip`).toBeTruthy();
        }
      }
    });

    it('zinsbouw: de tegels vormen precies een goed antwoord', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex).filter((i) => i.type === 'order')) {
        const words = (s) => normalize(s).split(' ').sort().join(' ');
        const tiles = words([item.start, ...item.tokens].filter(Boolean).join(' '));
        for (const a of item.answers) expect(words(expand(a)[0]), `${ex.id}: ${a}`).toBe(tiles);
        expect(gradeOrder(item.tokens, item).correct !== undefined).toBe(true);
      }
    });

    it('zoek de fout: de zin zelf wordt niet goed gerekend', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex).filter((i) => i.type === 'findError')) {
        expect(gradeText(item.sentence, item).correct, `${ex.id}: ${item.sentence}`).toBe(false);
      }
    });

    it('gap met keuzelijst: antwoord staat tussen de opties', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex).filter((i) => i.type === 'gap')) {
        for (const g of item.gaps.filter((x) => x.options)) expect(g.options).toContain(g.answers[0]);
      }
    });
  });
}

// ---------- Opbouw: vaste volgorde per hoofdstuk (PLAN.md in svenska_ovningar) ----------
// Vaste volgorde van de onderdelen. Onbekende id's zijn grammatica-onderdelen (B-site).
// A-site: woorden → oefeningen → luisteren → herhaling → woordenschat.
// B-site: woorden in „ord” → läsa → ord → grammatica → zoek de fout → lyssna → praktiskt → skriva → herhaling → woordenschat.
const SECTION_RANK = { woorden: 0, lasa: 1, ord: 2, oefeningen: 3, 'zoek-de-fout': 4, luisteren: 5, lyssna: 5, praktiskt: 6, skriva: 7, herhaling: 8, eindtoets: 8, woordenschat: 9 };
const GRAMMAR_RANK = 3;
// Binnen „oefeningen” (A-site): eerst de onderwerpen en gemengd, dan zoek de fout, dan lezen, dialoog en taak, schrijven.
// Een doeltaak (kind: taak) hoort bij de dialoog, ook al bestaat hij uit steps.
const exercisePhase = (ex) => {
  const types = new Set(ex.items.map((i) => i.type));
  if (ex.kind === 'taak') return 3;
  if (ex.text && !ex.listen) return 2;
  if (types.size === 1 && types.has('findError')) return 1;
  if (types.size === 1 && types.has('dialogue')) return 3;
  if (types.has('free')) return 4; // schrijfopdracht met voorbereidende stappen
  return 0;
};
const home = new Map(course.flatMap((c) => c.grammar.map((g) => [g.id, c.chapter])));

describe('opbouw van de hoofdstukken', () => {
  for (const ch of course) {
    it(`hoofdstuk ${ch.chapter}: onderdelen in de vaste volgorde`, () => {
      const ranks = ch.sections.map((s) => [s.id, SECTION_RANK[s.id] ?? GRAMMAR_RANK]);
      for (let i = 1; i < ranks.length; i++) {
        expect(ranks[i][1], `${ranks[i - 1][0]} hoort na ${ranks[i][0]}`).toBeGreaterThanOrEqual(ranks[i - 1][1]);
      }
    });

    it(`hoofdstuk ${ch.chapter}: oefeningen eerst, dan zoek de fout, lezen, dialoog en schrijven`, () => {
      for (const s of ch.sections.filter((x) => x.id === 'oefeningen')) {
        const phases = s.exercises.map((ex) => [ex.id, exercisePhase(ex)]);
        for (let i = 1; i < phases.length; i++) {
          expect(phases[i][1], `${phases[i][0]} staat na ${phases[i - 1][0]}`).toBeGreaterThanOrEqual(phases[i - 1][1]);
        }
      }
    });

    it(`hoofdstuk ${ch.chapter}: geen grammatica uit een later hoofdstuk`, () => {
      for (const ex of ch.exercises) for (const item of allItems(ex)) {
        const t = item.topic ?? ex.topic;
        if (home.has(t)) expect(home.get(t), `${ex.id}: topic ${t}`).toBeLessThanOrEqual(ch.chapter);
      }
    });

    it(`hoofdstuk ${ch.chapter}: een taak (kind: taak) blijft in de dagelijkse herhaling`, () => {
      for (const ex of ch.exercises.filter((x) => x.kind === 'taak')) {
        expect(ex.text, ex.id).toBeUndefined();
        expect(practiceEntries([ch]).some((e) => e.ex.id === ex.id), ex.id).toBe(true);
      }
    });

    // Onderwijskundige lijn (PLAN.md): makkelijke teksten vanaf H1, „Wat zeg je?” vanaf H5.
    const line = LINE.find((l) => ch.chapter >= l.from && ch.chapter <= l.to);
    it.runIf(line)(`hoofdstuk ${ch.chapter}: genoeg makkelijke teksten van de juiste lengte`, () => {
      const easy = ch.exercises.filter((ex) => ex.kind === 'makkelijk');
      expect(easy.length, `${line.level} vraagt minstens ${line.easyCount} makkelijke teksten`).toBeGreaterThanOrEqual(line.easyCount);
      for (const ex of easy) {
        const n = words(ex.text);
        expect(n, `${ex.id}: ${n} woorden, ${line.level} vraagt ${line.easy.join('–')}`).toBeGreaterThanOrEqual(line.easy[0]);
        expect(n, `${ex.id}: ${n} woorden, ${line.level} vraagt ${line.easy.join('–')}`).toBeLessThanOrEqual(line.easy[1]);
      }
    });

    it.runIf(ch.exercises.some((ex) => ex.kind === 'verhaal'))(`hoofdstuk ${ch.chapter}: een verhaal heeft de lengte van het niveau`, () => {
      expect(line?.story, `${line?.level ?? 'dit niveau'} heeft geen verhalen (LINE.story)`).toBeDefined();
      for (const ex of ch.exercises.filter((x) => x.kind === 'verhaal')) {
        const n = words(ex.text);
        expect(n, `${ex.id}: ${n} woorden, ${line.level} vraagt ${line.story.join('–')}`).toBeGreaterThanOrEqual(line.story[0]);
        expect(n, `${ex.id}: ${n} woorden, ${line.level} vraagt ${line.story.join('–')}`).toBeLessThanOrEqual(line.story[1]);
      }
    });

    it.runIf(ch.chapter >= 1)(`hoofdstuk ${ch.chapter}: een „Wat zeg je?”-oefening om zelf te maken`, () => {
      const n = ch.exercises.filter((ex) => ex.kind === 'situatie').reduce((a, ex) => a + ex.items.length, 0);
      expect(n).toBeGreaterThanOrEqual(4);
    });

    it.runIf(ch.vocab?.length)(`hoofdstuk ${ch.chapter}: de eerste woordenoefening staat vooraan`, () => {
      const first = ch.sections.find((s) => s.id === 'woorden' || s.id === 'ord');
      expect(first?.exercises.some((ex) => ex.id === 'woorden-sv-nl')).toBe(true);
    });
  }
});

describe('kind: taak', () => {
  const steps = { id: 's', type: 'steps', steps: [{ type: 'mc', prompt: 'p', options: ['a', 'b'], answer: 0 }] };
  const chapter = (extra) => ({ chapter: 1, canDo: [], exercises: [{ id: 'taak', title: 't', instruction: 'i', items: [steps], ...extra }] });
  const kindErrors = (ch) => validateChapter(ch).filter((e) => e.includes('/ taak:') && /kind|taak heeft/.test(e));
  it('alleen bekende waarden, en een taak zonder text', () => {
    expect(kindErrors(chapter({ kind: 'taak' }))).toEqual([]);
    expect(kindErrors(chapter({ kind: 'dialoog' })).join()).toMatch(/onbekende kind/);
    expect(kindErrors(chapter({ kind: 'taak', text: 'tekst' })).join()).toMatch(/geen text/);
  });
});

// ---------- Geleid schrijven (fase 3 van het verbeterplan) ----------
describe('geleid schrijven', () => {
  const step = (id) => ({ id, type: 'mc', prompt: 'p', options: ['a', 'b'], answer: 0 });
  const free = { id: 'vrij', type: 'free', prompt: 'schrijf' };
  const chapter = (items, extra = {}) => ({ chapter: 1, canDo: [{ text: 'x', topics: ['woordenschat'] }, { text: 'y', topics: ['woordenschat'] }], exercises: [{ id: 'skriv', title: 't', instruction: 'i', topic: 'woordenschat', items, ...extra }, { id: 'vulling', title: 't', instruction: 'i', topic: 'woordenschat', items: [1, 2, 3, 4, 5].map((n) => step('v' + n)) }] });
  const writingErrors = (ch) => validateChapter(ch).filter((e) => e.includes('skriv'));

  it('3 tot 5 nagekeken stappen en dan de vrije tekst is goed', () => {
    for (let n = WRITING_STEPS[0]; n <= WRITING_STEPS[1]; n++) {
      expect(writingErrors(chapter([...Array.from({ length: n }, (_, i) => step('s' + i)), free]))).toEqual([]);
    }
  });
  it('te weinig of te veel stappen, vrije tekst niet als laatste, of schudden: fout', () => {
    expect(writingErrors(chapter([step('a'), step('b'), free])).join()).toMatch(/2 voorbereidende/);
    expect(writingErrors(chapter([...Array.from({ length: 6 }, (_, i) => step('s' + i)), free])).join()).toMatch(/6 voorbereidende/);
    expect(writingErrors(chapter([free, step('a'), step('b'), step('c')])).join()).toMatch(/laatste stap/);
    expect(writingErrors(chapter([step('a'), step('b'), step('c'), free], { shuffle: true })).join()).toMatch(/shuffle/);
  });

  for (const ch of course) {
    const writing = ch.exercises.filter((ex) => ex.items.some((i) => i.type === 'free'));
    it.runIf(writing.length)(`hoofdstuk ${ch.chapter}: elke schrijfopdracht heeft nagekeken stappen ervoor`, () => {
      for (const ex of writing) {
        const steps = ex.items.filter((i) => i.type !== 'free');
        expect(steps.length, ex.id).toBeGreaterThanOrEqual(WRITING_STEPS[0]);
        expect(ex.items.at(-1).type, ex.id).toBe('free');
        expect(ex.items.at(-1).model, `${ex.id}: voorbeeldantwoord`).toBeTruthy();
      }
    });
  }
});
