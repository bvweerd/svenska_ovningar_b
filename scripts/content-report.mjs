// Report on the language content and the didactics, as Markdown (in CI: the summary of the test run).
// Usage: npm run content-report            (to the screen)
//        npm run content-report -- --out report.md
//
// The report rejects nothing: it shows where the content differs from the line in PLAN.md. Everything is an
// approximation without a dictionary or language model (the ground rules: no AI). How things are measured is
// explained at each part. The B site counts the content of the A site (the other course repo) as known material.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as yaml from 'js-yaml';

import { root, name, sibling, siblingName } from './sibling.mjs';
import { isProduce } from '../src/core/items/index.js';
import { measure, LINE } from './difficulty-report.mjs';

// ---------- reading ----------

export function loadChapters(repo) {
  const dir = path.join(repo, 'content', 'chapters');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()
    .map((f) => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')))
    .sort((a, b) => a.chapter - b.chapter);
}

const REVIEW = new Set(['herhaling', 'eindtoets']);
const INPUT_SECTIONS = new Set(['luisteren', 'lyssna', 'lasa']);
const OUTPUT_SECTIONS = new Set(['skriva', 'praktiskt']);

/** All questions of a chapter with their exercise and section; the steps of `steps` separately. */
export function questions(ch, { review = false } = {}) {
  const out = [];
  for (const s of ch.sections ?? []) {
    if (!review && REVIEW.has(s.id)) continue;
    for (const ex of s.exercises ?? []) for (const it of ex.items ?? []) {
      for (const x of it.type === 'steps' ? it.steps ?? [] : [it]) {
        out.push({ item: x, parent: it, ex, section: s.id, topic: x.topic ?? it.topic ?? ex.topic, review: REVIEW.has(s.id) });
      }
    }
  }
  return out;
}

// ---------- text and words ----------

const TOKEN = /\p{L}+(?:[-']\p{L}+)*/gu;
export const tokens = (s) => String(s ?? '').replace(/\*\*|\*/g, '').match(TOKEN) ?? [];

/** All variants of an answer: {a|b} → a and b, [x] → with and without x. */
const variants = (s) => String(s ?? '').replace(/[[\]]/g, ' ').replace(/\{([^}]*)\}/g, (_, alts) => alts.replace(/\|/g, ' '));
const list = (v) => (v == null ? [] : [].concat(v));

/** Swedish text in a question (without the Dutch instructions). */
export function swedishOf(item) {
  const parts = [];
  for (const a of list(item.answers)) parts.push(variants(a));
  for (const k of ['text', 'say', 'sentence', 'statement', 'model', 'start', 'correction']) {
    if (typeof item[k] === 'string') parts.push(variants(item[k]).replace(/___/g, ' '));
  }
  for (const t of list(item.tokens)) parts.push(String(t));
  for (const g of list(item.gaps)) for (const a of list(g.answers)) parts.push(variants(a));
  if (item.type === 'transform' || item.type === 'findError') parts.push(String(item.prompt ?? ''));
  for (const st of list(item.steps)) parts.push(swedishOf(st));
  return parts.join(' ');
}

const vocabText = (v) => [v.sv, v.def, v.pl, v.plDef, v.ex].filter(Boolean).join(' ');

/** Swedish text of a chapter: word list, texts and questions (without the review unless `review`; without texts in `skip`). */
function chapterCorpus(ch, skip = new Set(), { review = false } = {}) {
  const parts = (ch.vocab ?? []).map(vocabText);
  for (const s of ch.sections ?? []) {
    if (!review && REVIEW.has(s.id)) continue;
    for (const ex of s.exercises ?? []) {
      if (skip.has(ex)) continue;
      if (ex.text) parts.push(ex.text);
      for (const it of ex.items ?? []) parts.push(swedishOf(it));
    }
  }
  return parts.join(' ');
}

const lower = (ts) => ts.map((t) => t.toLowerCase());

/** Does someone already know this word? An inflection of a known word counts too (fråga → frågorna, klara → klarat). */
export function knownWord(word, sets) {
  if (sets.some((k) => k.has(word))) return true;
  for (let cut = 1; cut <= 4 && word.length - cut >= 4; cut++) {
    const stem = word.slice(0, -cut);
    if (sets.some((k) => k.has(stem) || k.has(`${stem}a`) || k.has(`${stem}e`))) return true;
  }
  return false;
}

/** Word forms of a word from the word list, and a stem to recognise inflections. */
export function forms(v) {
  const strip = (s) => String(s ?? '').replace(/^\([^)]*\)\s*/, '').replace(/^(en|ett|att)\s+/i, '').replace(/\s*\(.*\)\s*$/, '').trim().toLowerCase();
  const head = strip(v.sv).split(/\s+/)[0] ?? '';
  const exact = new Set([head, ...[v.def, v.pl, v.plDef].filter(Boolean).map((f) => strip(f).split(/\s+/).at(-1))]);
  // Verbs and adjectives: simma → simmar, simmade; stor → stora, större (approximation).
  const stem = head.length >= 4 ? head.replace(/[ae]$/, '') : null;
  return { head, exact, stem };
}

const matches = (f, tokenSet) => {
  for (const x of f.exact) if (tokenSet.has(x)) return true;
  if (!f.stem) return false;
  for (const t of tokenSet) if (t.startsWith(f.stem) && t.length - f.stem.length <= 4) return true;
  return false;
};

// ---------- measurements ----------

/** Four strands (Nation), approximated per question. Fluency is in the app (quick rounds), not in the content. */
export function strand(q) {
  const { item, parent, ex, section } = q;
  if (ex.kind === 'situatie' || ex.kind === 'taak' || ['free', 'dialogue'].includes(item.type)
    || OUTPUT_SECTIONS.has(section) || (parent.type === 'steps' && (parent.steps ?? []).some((s) => s.type === 'free'))) return 'output';
  if (ex.text || ex.kind === 'makkelijk' || INPUT_SECTIONS.has(section) || item.type === 'truefalse' || item.type === 'listen') return 'input';
  return 'vorm';
}

const hasFeedback = (item) => list(item.feedback).length > 0 || list(item.gaps).some((g) => list(g.feedback).length > 0);
/** Number of right answers a question accepts (each {a|b} multiplies, each [x] doubles). */
const answerVariants = (item) => list(item.answers).reduce((n, a) => {
  const alts = (String(a).match(/\{[^}]*\}/g) ?? []).reduce((m, alt) => m * alt.split('|').length, 1);
  return n + alts * 2 ** (String(a).match(/\[[^\]]*\]/g) ?? []).length;
}, 0);
const words = (s) => tokens(s).length;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const lineFor = (n) => LINE.find((l) => n >= l.from && n <= l.to);

export function analyse(chapters, before = []) {
  const known = new Set(lower(tokens(before.map((ch) => chapterCorpus(ch)).join(' '))));
  // Names: words that never occur with a small letter (Linda, Uppsala), also at the start of a sentence.
  const lowerSeen = new Set(tokens([...before, ...chapters].map((ch) => chapterCorpus(ch)).join(' ')).filter((t) => t[0] === t[0].toLowerCase()));
  // Back later: in the review of a later chapter you see the word again too.
  const later = chapters.map((ch, i) => new Set(lower(tokens(chapters.slice(i + 1).map((c) => chapterCorpus(c, new Set(), { review: true })).join(' ')))));
  // Grammar card → the chapter it is in (both sites).
  const cardChapter = new Map();
  for (const ch of [...before, ...chapters]) for (const g of ch.grammar ?? []) cardChapter.set(g.id, ch.chapter);

  const rows = [];
  for (const [i, ch] of chapters.entries()) {
    const qs = questions(ch);
    const all = questions(ch, { review: true });
    const strands = { input: 0, output: 0, vorm: 0 };
    for (const q of qs) strands[strand(q)]++;
    const produce = qs.filter((q) => isProduce(q.item));
    const translate = qs.filter((q) => q.item.type === 'translate');
    const narrow = qs.filter((q) => ['translate', 'transform'].includes(q.item.type) && answerVariants(q.item) === 1
      && words(variants(list(q.item.answers)[0])) >= 6);

    // Vocabulary: does a word come back in later chapters, and is it used in an exercise here?
    const vocab = ch.vocab ?? [];
    const exerciseWords = new Set(lower(tokens(chapterCorpus({ ...ch, vocab: [] }))));
    const recur = vocab.filter((v) => matches(forms(v), later[i]));
    const onlyList = vocab.filter((v) => !matches(forms(v), exerciseWords));

    // Easy texts: which part of the words is already known (earlier chapters + the rest of this chapter)?
    const exercises = (ch.sections ?? []).filter((s) => !REVIEW.has(s.id)).flatMap((s) => s.exercises ?? []);
    const texts = exercises.filter((ex) => ex.text);
    const seenHere = new Set(lower(tokens(chapterCorpus(ch, new Set(texts)))));
    const coverage = texts.map((ex) => {
      const ts = tokens(ex.text);
      let total = 0;
      const unknown = new Set();
      for (const t of ts) {
        const l = t.toLowerCase();
        if (t[0] !== l[0] && !lowerSeen.has(l)) continue; // name
        total++;
        if (!knownWord(l, [known, seenHere])) unknown.add(l);
      }
      const miss = ts.filter((t) => unknown.has(t.toLowerCase())).length;
      return { id: ex.id, easy: ex.kind === 'makkelijk' || ex.kind === 'verhaal', listen: !!ex.listen, words: total, known: total ? 1 - miss / total : 1, unknown: [...unknown] };
    });

    // Grammar: questions per card in this chapter, and whether the card comes back later (also in reviews).
    const cards = (ch.grammar ?? []).map((g) => {
      const here = all.filter((q) => q.topic === g.id).length;
      const after = chapters.slice(i + 1).reduce((n, c) => n + questions(c, { review: true }).filter((q) => q.topic === g.id).length, 0)
        + all.filter((q) => q.review && q.topic === g.id).length;
      const cando = (ch.canDo ?? []).some((c) => (c.topics ?? []).includes(g.id));
      return { id: g.id, title: g.title, here, after, cando };
    });
    const forward = all.filter((q) => q.topic && cardChapter.has(q.topic) && cardChapter.get(q.topic) > ch.chapter).length;

    const canDo = (ch.canDo ?? []).map((c) => ({ text: c.text, n: all.filter((q) => (c.topics ?? []).includes(q.topic)).length }));

    rows.push({
      chapter: ch.chapter, m: measure(ch), line: lineFor(ch.chapter), qs: qs.length, strands,
      produce: produce.length, feedback: produce.filter((q) => hasFeedback(q.item)).length,
      translate: translate.length, narrow: narrow.length,
      vocab: vocab.length, recur: recur.length, onlyList: onlyList.map((v) => v.sv),
      noRecur: vocab.filter((v) => !recur.includes(v)).map((v) => v.sv),
      coverage, cards, forward, canDo,
    });
    for (const t of tokens(chapterCorpus(ch))) known.add(t.toLowerCase());
  }

  // Duplicate questions: the same task sentence (prompt or Swedish sentence) more than once on the site.
  const seen = new Map();
  for (const ch of chapters) for (const q of questions(ch)) {
    const key = String(q.item.prompt ?? q.item.text ?? q.item.sentence ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (key.length < 12) continue;
    seen.set(key, [...(seen.get(key) ?? []), ch.chapter]);
  }
  const dupes = [...seen].filter(([, chs]) => chs.length > 1);
  return { rows, dupes };
}

// ---------- Markdown ----------

export const TH = { easyKnown: 0.95, readKnown: 0.9, feedback: 0.5, translateA2: 0.35, recur: 0.4, cardMin: 8, cardLater: 3 };

/** Points of attention: where a chapter is below the line or a guideline. Text in Markdown (with `code`), in Dutch: the page Verantwoording shows it too. */
export function attention(rows) {
  const flags = [];
  const flag = (chapter, text) => flags.push({ chapter, text });
  for (const r of rows) {
    const l = r.line;
    if (l) {
      if (r.m.questions < l.questions) flag(r.chapter, `${r.m.questions} vragen (lijn ≥ ${l.questions}).`);
      if (r.m.answer < l.answer[0]) flag(r.chapter, `antwoordzin gemiddeld ${r.m.answer.toFixed(1)} woorden (lijn ${l.answer.join('–')}).`);
      if (r.m.answer > l.answer[1] + 2) flag(r.chapter, `antwoordzin gemiddeld ${r.m.answer.toFixed(1)} woorden, ruim boven de lijn (${l.answer.join('–')}).`);
      if (r.m.text && r.m.text < l.text[0]) flag(r.chapter, `leestekst ${r.m.text} woorden (lijn ${l.text.join('–')}).`);
    }
    for (const c of r.coverage) {
      if (c.easy && r.chapter >= 2 && c.known < TH.easyKnown) flag(r.chapter, `makkelijke tekst \`${c.id}\`: ${Math.round(c.known * 100)}% bekende woorden (doel ≥ 95%). Nieuw: ${c.unknown.slice(0, 8).join(', ')}${c.unknown.length > 8 ? ' …' : ''}`);
    }
    if (r.produce && r.feedback / r.produce < TH.feedback) flag(r.chapter, `${pct(r.feedback, r.produce)}% van de zelf-maakvragen heeft foutregels.`);
    if (r.chapter >= 7 && r.qs && r.translate / r.qs > TH.translateA2) flag(r.chapter, `${pct(r.translate, r.qs)}% vertalen (vanaf A2 hoort vertalen niet de hoofdvorm te zijn).`);
    const thin = r.cards.filter((c) => c.here < TH.cardMin);
    if (thin.length) flag(r.chapter, `weinig vragen bij ${thin.map((c) => `\`${c.id}\` (${c.here})`).join(', ')} (richtlijn ≥ ${TH.cardMin}).`);
    const once = r.chapter < rows.at(-1).chapter ? r.cards.filter((c) => c.after === 0) : [];
    if (once.length) flag(r.chapter, `komt in geen latere vraag of herhaling terug: ${once.map((c) => `\`${c.id}\``).join(', ')}.`);
    // A card that a can-do goal rests on should come back later in new sentences (variation),
    // not only as the same question in the daily review.
    const few = r.cards.filter((c) => c.cando && c.after > 0 && c.after < TH.cardLater);
    if (few.length) flag(r.chapter, `kan-doen-onderwerp komt later weinig terug: ${few.map((c) => `\`${c.id}\` (${c.after})`).join(', ')} (richtlijn ≥ ${TH.cardLater} nieuwe vragen).`);
    if (r.forward) flag(r.chapter, `${r.forward} vragen over grammatica uit een later hoofdstuk.`);
    // Near the end of the site few chapters follow anyway: only report this when at least 3 more follow.
    if (r.vocab && rows.at(-1).chapter - r.chapter >= 3 && r.recur / r.vocab < TH.recur) flag(r.chapter, `maar ${pct(r.recur, r.vocab)}% van de woorden komt in latere hoofdstukken terug.`);
  }
  return flags;
}

export function report({ site, chapters, before = [], beforeName = null }) {
  const { rows, dupes } = analyse(chapters, before);
  const flags = attention(rows).map((f) => `- **H${f.chapter}**: ${f.text}`);

  const out = [];
  const p = (...l) => out.push(...l);
  const total = rows.reduce((n, r) => n + r.qs, 0);
  const vocabTotal = rows.reduce((n, r) => n + r.vocab, 0);
  p(`# Content and didactics: ${site}`, '',
    `${rows.length} chapters, ${total} questions (without review), ${vocabTotal} words in the word lists.`
    + (before.length ? ` Known material beforehand: ${before.length} chapters of ${beforeName}.` : '')
    + (beforeName && !before.length ? ` Note: ${beforeName} not found, so no known material beforehand.` : ''), '',
    'Signals, not a verdict: the numbers are approximations without a dictionary. The line is in `PLAN.md`.', '');

  p(`## Points of attention (${flags.length})`, '', ...(flags.length ? flags : ['None.']), '');

  p('## Structure per chapter', '',
    'Questions, answer sentence and reading text as in `npm run difficulty-report`; strands = share of the questions.',
    '',
    '| Ch | level | questions | answer sentence | reading text | produced | input | output | form | translate | error rules |',
    '|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of rows) {
    const s = r.strands;
    p(`| ${r.chapter} | ${r.line?.level ?? '–'} | ${r.m.questions} | ${r.m.answer.toFixed(1)} | ${r.m.text} | ${Math.round(r.m.produce * 100)}% | ${pct(s.input, r.qs)}% | ${pct(s.output, r.qs)}% | ${pct(s.vorm, r.qs)}% | ${pct(r.translate, r.qs)}% | ${pct(r.feedback, r.produce)}% |`);
  }
  const sum = rows.reduce((a, r) => ({ input: a.input + r.strands.input, output: a.output + r.strands.output, vorm: a.vorm + r.strands.vorm }), { input: 0, output: 0, vorm: 0 });
  p('', `Total: input ${pct(sum.input, total)}%, output ${pct(sum.output, total)}%, form ${pct(sum.vorm, total)}%. Nation advises roughly a quarter per strand; fluency is in the app (quick rounds, fluency round), not in this count.`,
    '', '<details><summary>How the strands and the other columns are counted</summary>', '',
    '- **input** (meaning): questions with a text, easy texts, listening questions, true/false;',
    '- **output** (meaning): „Wat zeg je?” (`kind: situatie`), tasks, dialogues, (guided) writing;',
    '- **form**: the rest (fill in, choose, translate, transform, word order, find the mistake);',
    '- **translate**: `translate` relative to all questions; **error rules**: produced questions with at least one `feedback` rule.',
    '', '</details>', '');

  p('## Vocabulary', '',
    '| Ch | words | comes back later | only in the list |', '|---:|---:|---:|---|');
  for (const r of rows) {
    const only = r.onlyList.length ? `${r.onlyList.length}: ${r.onlyList.slice(0, 6).join(', ')}${r.onlyList.length > 6 ? ' …' : ''}` : '–';
    p(`| ${r.chapter} | ${r.vocab} | ${r.vocab ? `${pct(r.recur, r.vocab)}%` : '–'} | ${only} |`);
  }
  p('', '- **Comes back later**: the word (or a form of it) is in a question or text of a later chapter on this site. Words that come back are remembered better (spacing).',
    '- **Only in the list**: the word is in the word list, but in no question or text of the chapter itself (it is in the generated word exercises).',
    '- Forms are recognised by the plural, the definite form and a stem (simma → simmar, simmade); irregular forms are sometimes missed.', '');

  p('## Texts: known words', '',
    'Share of the words in a text that occurred before (earlier chapters and the rest of this chapter). Target for easy texts: 95–98%. Names (words that never occur with a small letter) do not count. An inflection of a known word counts as known (approximation: same stem).', '',
    '| Ch | text | kind | words | known | new words |', '|---:|---|---|---:|---:|---|');
  for (const r of rows) for (const c of r.coverage) {
    p(`| ${r.chapter} | \`${c.id}\` | ${c.easy ? 'easy' : c.listen ? 'listening text' : 'reading text'} | ${c.words} | ${Math.round(c.known * 100)}% | ${c.unknown.slice(0, 6).join(', ')}${c.unknown.length > 6 ? ` … (+${c.unknown.length - 6})` : ''} |`);
  }
  p('');

  p('## Grammar', '',
    'Per grammar card: the questions in its own chapter, and how many new questions the topic still has after that (review sections and later chapters). The daily review also brings back old questions; this is about the topic in new sentences and contexts (variation).', '',
    '| Ch | card | questions | back later |', '|---:|---|---:|---:|');
  for (const r of rows) for (const c of r.cards) p(`| ${r.chapter} | ${c.title ?? c.id} | ${c.here} | ${c.after} |`);
  p('');

  p('## Can-do goals', '', 'Number of questions that count for the check mark (test: at least 5).', '',
    '| Ch | goal | questions |', '|---:|---|---:|');
  for (const r of rows) for (const c of r.canDo) p(`| ${r.chapter} | ${c.text.replace(/\|/g, '/')} | ${c.n} |`);
  p('');

  const narrow = rows.filter((r) => r.narrow);
  p('## Room for other answers', '',
    'Translate and transform questions with an answer of 6+ words and only one right form (no `{a|b}` or `[...]`). Longer sentences often have more right answers; those are then marked wrong.', '',
    narrow.length ? narrow.map((r) => `H${r.chapter}: ${r.narrow}`).join(' · ') : 'None.', '');

  p('## Duplicate questions', '', dupes.length
    ? `${dupes.length} times the same task sentence in more than one place (may be on purpose): ${dupes.slice(0, 10).map(([k, chs]) => `„${k.slice(0, 50)}${k.length > 50 ? '…' : ''}” (H${chs.join(', H')})`).join('; ')}${dupes.length > 10 ? ' …' : ''}`
    : 'None.', '');
  return out.join('\n');
}

// ---------- command line ----------

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const chapters = loadChapters(root);
  const isB = name.endsWith('_b');
  const before = isB ? loadChapters(sibling) : [];
  const md = report({ site: name, chapters, before, beforeName: isB ? siblingName : null });
  const i = process.argv.indexOf('--out');
  if (i > 0 && process.argv[i + 1]) fs.writeFileSync(process.argv[i + 1], `${md}\n`);
  else console.log(md);
}
