// Checks all lesson content: the structure, and that the checker accepts the content's own answers
// and rejects the recorded wrong answers.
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

it.runIf(index.levels)('every chapter in index.yaml has a known level', () => {
  const ids = new Set(index.levels.map((l) => l.id));
  for (const c of index.chapters) expect(ids.has(c.level), `chapter ${c.chapter}`).toBe(true);
});

it('sorting: every category is used', () => {
  for (const ch of course) for (const ex of ch.exercises) for (const item of ex.items.filter((i) => i.type === 'sort')) {
    item.categories.forEach((_, c) => expect(item.items.some((x) => x.cat === c), `${ex.id}: category ${c}`).toBe(true));
  }
});

it('a hint does not give away the answer (except what is already in the question)', () => {
  // Swedish words in a hint are in italics, bold or between „”; the rest is Dutch.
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
      if (!/\s/.test(w) && inHint.has(w) && !shown.has(w)) bad.push(`chapter ${ch.chapter} / ${ex.id} / ${item.id}: the hint contains the answer "${a}"`);
    }
  }
  expect(bad).toEqual([]);
});

it('every file belongs to a chapter from index.yaml', () => {
  const known = new Set(index.chapters.map((c) => c.chapter));
  for (const r of raw) expect(known.has(r.data.chapter), r.file).toBe(true);
});

it('a word in more than one chapter has the same translation and forms everywhere', () => {
  const first = new Map();
  for (const ch of course) for (const v of ch.vocab ?? []) {
    const key = v.sv.toLowerCase();
    const sig = JSON.stringify([v.nl, v.def ?? null, v.pl ?? null]);
    if (!first.has(key)) first.set(key, { ch: ch.chapter, sig });
    else if (first.get(key).sig !== sig) {
      // A different meaning on purpose is allowed, but then with the same forms.
      const [, def, pl] = JSON.parse(first.get(key).sig);
      expect([v.def ?? null, v.pl ?? null], `${v.sv}: chapter ${first.get(key).ch} and ${ch.chapter}`).toEqual([def, pl]);
    }
  }
});

it('the translation of a word does not give away the Swedish (that belongs in note)', () => {
  // The translation is the question in „Hoe zeg je het in het Zweeds?” and the right choice in „Wat betekent het?”.
  const bare = (s) => s.toLowerCase().replace(/^(en|ett|att) /, '');
  const leaks = [];
  for (const ch of course) for (const v of ch.vocab ?? []) {
    const nl = v.nl.toLowerCase();
    const inParens = (nl.match(/\([^)]*\)/g) ?? []).join(' ');
    const has = (text, w) => new RegExp(`(^|[^a-zåäöéü])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-zåäöéü])`).test(text);
    // A loan word (café, podcast) is allowed; Swedish in brackets, after = or with å/ä/ö (not the diaeresis in coöperatie) is not.
    if (/=|[åä]|(^|[^aeiou])ö/.test(nl) || [v.sv, ...(v.alt ?? [])].some((a) => has(inParens, bare(a)))) leaks.push(`H${ch.chapter} ${v.sv}: ${v.nl}`);
  }
  expect(leaks).toEqual([]);
});

for (const ch of course) {
  describe(`chapter ${ch.chapter}`, () => {
    it('grammar ids are unique in the whole course', () => {
      for (const g of ch.grammar) expect(allTopics.filter((t) => t === g.id).length, g.id).toBe(1);
    });

    it('has a valid structure', () => expect(validateChapter(ch, allTopics)).toEqual([]));

    it('a rewrite between other questions says what to do', () => {
      // "Gemengde vragen" does not tell you; in an exercise of one type the instruction does.
      const bad = ch.exercises.flatMap((ex) => {
        const mixed = new Set((ex.items ?? []).map((i) => i.type)).size > 1 && /^Gemengde vragen/.test(ex.instruction ?? '');
        return mixed ? ex.items.filter((i) => i.type === 'transform' && !i.task).map((i) => `${ex.id}/${i.id}`) : [];
      });
      expect(bad).toEqual([]);
    });

    it('accepts all its own answers', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex)) for (const spec of textSpecs(item)) {
        for (const a of spec.answers) for (const v of expand(a)) {
          expect(gradeText(v, spec).correct, `${ex.id}: "${v}"`).toBe(true);
          expect(v.includes('|') || v.includes('{') || v.includes('['), `${ex.id}: pattern not expanded correctly: "${v}"`).toBe(false);
        }
      }
    });

    it('with word tiles the first answer can be laid and is right', () => {
      setKnownWords(...knownWords(course));
      for (const ex of ch.exercises) for (const item of allItems(ex)) for (const spec of textSpecs(item)) {
        if (!spec.answers || !isSentence(spec.answers)) continue;
        const { start, body } = tileStart(spec);
        const line = [start, ...answerTiles(body)].filter(Boolean).join(' ');
        expect(gradeText(line, spec).correct, `${ex.id} ${item.id ?? ''}: tiles "${line}"`).toBe(true);
      }
    });

    it('rejects all recorded mistakes', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex)) for (const spec of textSpecs(item)) {
        for (const f of spec.feedback ?? []) for (const m of [].concat(f.match ?? [])) for (const v of expand(m)) {
          expect(gradeText(v, spec).correct, `${ex.id}: mistake "${v}" is marked right`).toBe(false);
          expect(f.tip, `${ex.id}: empty tip`).toBeTruthy();
        }
      }
    });

    it('word order: the tiles form exactly one right answer', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex).filter((i) => i.type === 'order')) {
        const words = (s) => normalize(s).split(' ').sort().join(' ');
        const tiles = words([item.start, ...item.tokens].filter(Boolean).join(' '));
        for (const a of item.answers) expect(words(expand(a)[0]), `${ex.id}: ${a}`).toBe(tiles);
        expect(gradeOrder(item.tokens, item).correct !== undefined).toBe(true);
      }
    });

    it('find the mistake: the sentence itself is not marked right', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex).filter((i) => i.type === 'findError')) {
        expect(gradeText(item.sentence, item).correct, `${ex.id}: ${item.sentence}`).toBe(false);
      }
    });

    it('gap with a choice list: the answer is among the options', () => {
      for (const ex of ch.exercises) for (const item of allItems(ex).filter((i) => i.type === 'gap')) {
        for (const g of item.gaps.filter((x) => x.options)) expect(g.options).toContain(g.answers[0]);
      }
    });
  });
}

// ---------- Structure: fixed order per chapter (PLAN.md in svenska_ovningar) ----------
// Fixed order of the sections. Unknown ids are grammar sections (B site).
// A site: words → exercises → listening → review → vocabulary.
// B site: words in "ord" → läsa → ord → grammar → find the mistake → lyssna → praktiskt → skriva → review → vocabulary.
const SECTION_RANK = { woorden: 0, lasa: 1, ord: 2, oefeningen: 3, 'zoek-de-fout': 4, luisteren: 5, lyssna: 5, praktiskt: 6, skriva: 7, herhaling: 8, eindtoets: 8, woordenschat: 9 };
const GRAMMAR_RANK = 3;
// Within "oefeningen" (A site): first the topics and mixed, then find the mistake, then reading, dialogue and task, writing.
// A task (kind: taak) belongs with the dialogue, even though it consists of steps.
const exercisePhase = (ex) => {
  const types = new Set(ex.items.map((i) => i.type));
  if (ex.kind === 'taak') return 3;
  if (ex.text && !ex.listen) return 2;
  if (types.size === 1 && types.has('findError')) return 1;
  if (types.size === 1 && types.has('dialogue')) return 3;
  if (types.has('free')) return 4; // writing task with preparatory steps
  return 0;
};
const home = new Map(course.flatMap((c) => c.grammar.map((g) => [g.id, c.chapter])));

describe('structure of the chapters', () => {
  for (const ch of course) {
    it(`chapter ${ch.chapter}: sections in the fixed order`, () => {
      const ranks = ch.sections.map((s) => [s.id, SECTION_RANK[s.id] ?? GRAMMAR_RANK]);
      for (let i = 1; i < ranks.length; i++) {
        expect(ranks[i][1], `${ranks[i - 1][0]} should come after ${ranks[i][0]}`).toBeGreaterThanOrEqual(ranks[i - 1][1]);
      }
    });

    it(`chapter ${ch.chapter}: exercises first, then find the mistake, reading, dialogue and writing`, () => {
      for (const s of ch.sections.filter((x) => x.id === 'oefeningen')) {
        const phases = s.exercises.map((ex) => [ex.id, exercisePhase(ex)]);
        for (let i = 1; i < phases.length; i++) {
          expect(phases[i][1], `${phases[i][0]} comes after ${phases[i - 1][0]}`).toBeGreaterThanOrEqual(phases[i - 1][1]);
        }
      }
    });

    it(`chapter ${ch.chapter}: no grammar from a later chapter`, () => {
      for (const ex of ch.exercises) for (const item of allItems(ex)) {
        const t = item.topic ?? ex.topic;
        if (home.has(t)) expect(home.get(t), `${ex.id}: topic ${t}`).toBeLessThanOrEqual(ch.chapter);
      }
    });

    it(`chapter ${ch.chapter}: a task (kind: taak) stays in the daily review`, () => {
      for (const ex of ch.exercises.filter((x) => x.kind === 'taak')) {
        expect(ex.text, ex.id).toBeUndefined();
        expect(practiceEntries([ch]).some((e) => e.ex.id === ex.id), ex.id).toBe(true);
      }
    });

    // Didactic line (PLAN.md): easy texts from chapter 1, „Wat zeg je?” from chapter 5.
    const line = LINE.find((l) => ch.chapter >= l.from && ch.chapter <= l.to);
    it.runIf(line)(`chapter ${ch.chapter}: enough easy texts of the right length`, () => {
      const easy = ch.exercises.filter((ex) => ex.kind === 'makkelijk');
      expect(easy.length, `${line.level} asks for at least ${line.easyCount} easy texts`).toBeGreaterThanOrEqual(line.easyCount);
      for (const ex of easy) {
        const n = words(ex.text);
        expect(n, `${ex.id}: ${n} words, ${line.level} asks for ${line.easy.join('–')}`).toBeGreaterThanOrEqual(line.easy[0]);
        expect(n, `${ex.id}: ${n} words, ${line.level} asks for ${line.easy.join('–')}`).toBeLessThanOrEqual(line.easy[1]);
      }
    });

    it.runIf(ch.exercises.some((ex) => ex.kind === 'verhaal'))(`chapter ${ch.chapter}: a story has the length of the level`, () => {
      expect(line?.story, `${line?.level ?? 'this level'} has no stories (LINE.story)`).toBeDefined();
      for (const ex of ch.exercises.filter((x) => x.kind === 'verhaal')) {
        const n = words(ex.text);
        expect(n, `${ex.id}: ${n} words, ${line.level} asks for ${line.story.join('–')}`).toBeGreaterThanOrEqual(line.story[0]);
        expect(n, `${ex.id}: ${n} words, ${line.level} asks for ${line.story.join('–')}`).toBeLessThanOrEqual(line.story[1]);
      }
    });

    it.runIf(ch.chapter >= 1)(`chapter ${ch.chapter}: a „Wat zeg je?” exercise to produce language yourself`, () => {
      const n = ch.exercises.filter((ex) => ex.kind === 'situatie').reduce((a, ex) => a + ex.items.length, 0);
      expect(n).toBeGreaterThanOrEqual(4);
    });

    it.runIf(ch.vocab?.length)(`chapter ${ch.chapter}: the first word exercise is at the front`, () => {
      const first = ch.sections.find((s) => s.id === 'woorden' || s.id === 'ord');
      expect(first?.exercises.some((ex) => ex.id === 'woorden-sv-nl')).toBe(true);
    });
  }
});

describe('kind: taak', () => {
  const steps = { id: 's', type: 'steps', steps: [{ type: 'mc', prompt: 'p', options: ['a', 'b'], answer: 0 }] };
  const chapter = (extra) => ({ chapter: 1, canDo: [], exercises: [{ id: 'taak', title: 't', instruction: 'i', items: [steps], ...extra }] });
  const kindErrors = (ch) => validateChapter(ch).filter((e) => e.includes('/ taak:') && /kind|taak heeft/.test(e));
  it('only known values, and a task without text', () => {
    expect(kindErrors(chapter({ kind: 'taak' }))).toEqual([]);
    expect(kindErrors(chapter({ kind: 'dialoog' })).join()).toMatch(/onbekende kind/);
    expect(kindErrors(chapter({ kind: 'taak', text: 'tekst' })).join()).toMatch(/geen text/);
  });
});

// ---------- Guided writing (phase 3 of the improvement plan) ----------
describe('guided writing', () => {
  const step = (id) => ({ id, type: 'mc', prompt: 'p', options: ['a', 'b'], answer: 0 });
  const free = { id: 'vrij', type: 'free', prompt: 'schrijf' };
  const chapter = (items, extra = {}) => ({ chapter: 1, canDo: [{ text: 'x', topics: ['woordenschat'] }, { text: 'y', topics: ['woordenschat'] }], exercises: [{ id: 'skriv', title: 't', instruction: 'i', topic: 'woordenschat', items, ...extra }, { id: 'vulling', title: 't', instruction: 'i', topic: 'woordenschat', items: [1, 2, 3, 4, 5].map((n) => step('v' + n)) }] });
  const writingErrors = (ch) => validateChapter(ch).filter((e) => e.includes('skriv'));

  it('3 to 5 checked steps and then the free text is right', () => {
    for (let n = WRITING_STEPS[0]; n <= WRITING_STEPS[1]; n++) {
      expect(writingErrors(chapter([...Array.from({ length: n }, (_, i) => step('s' + i)), free]))).toEqual([]);
    }
  });
  it('too few or too many steps, free text not last, or shuffling: wrong', () => {
    expect(writingErrors(chapter([step('a'), step('b'), free])).join()).toMatch(/2 voorbereidende/);
    expect(writingErrors(chapter([...Array.from({ length: 6 }, (_, i) => step('s' + i)), free])).join()).toMatch(/6 voorbereidende/);
    expect(writingErrors(chapter([free, step('a'), step('b'), step('c')])).join()).toMatch(/laatste stap/);
    expect(writingErrors(chapter([step('a'), step('b'), step('c'), free], { shuffle: true })).join()).toMatch(/shuffle/);
  });

  for (const ch of course) {
    const writing = ch.exercises.filter((ex) => ex.items.some((i) => i.type === 'free'));
    it.runIf(writing.length)(`chapter ${ch.chapter}: every writing task has checked steps before it`, () => {
      for (const ex of writing) {
        const steps = ex.items.filter((i) => i.type !== 'free');
        expect(steps.length, ex.id).toBeGreaterThanOrEqual(WRITING_STEPS[0]);
        expect(ex.items.at(-1).type, ex.id).toBe('free');
        expect(ex.items.at(-1).model, `${ex.id}: example answer`).toBeTruthy();
      }
    });
  }
});
