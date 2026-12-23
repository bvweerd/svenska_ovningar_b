// Spelling check of the Swedish with Hunspell and the dictionary sv_SE (offline, only in the tests and this
// script, not in the app). Install: apt-get install hunspell hunspell-sv (CI does that itself). Without
// hunspell the test is skipped outside CI.
// Usage: npm run spelling                  (unknown words with the place where they were found)
//        npm run spelling -- --write       (puts all unknown words in content/stavning.txt)
//
// Checked: the mock exams (loadExams), word list (sv, forms, example sentence), texts and all right answers (every variant of
// {a|b} and [..]), sentences of gap/listen/dictation, word tiles and the Swedish task of transform. Not checked:
// the wrong sentence of find the mistake (it contains the mistake on purpose), error rules and Dutch instructions.
// That is why these are left out too: text in brackets (outside the word list: it holds the Dutch meaning or a
// hint), a gap sentence with → (word formation, with a Dutch explanation; the answers do count) and a short
// instruction before a colon in transform („Maak één zin: …”).
//
// The dictionary lacks some words (technical terms, compounds, parts like "hälso-"). They are in
// content/stavning.txt, one per line; a word in there has been checked and approved. The test fails on
// every word that the dictionary does not know and that is not in that list: a typo or a new word.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as yaml from 'js-yaml';

import { root } from './sibling.mjs';
import { loadChapters } from './content-report.mjs';
import { expand } from '../src/core/check/normalize.js';

const list = (v) => (v == null ? [] : [].concat(v));
const WORD = /\p{L}+(?:[-'’]\p{L}+)*/gu;

/** All Swedish text of a chapter as [place, text]. */
export function swedishTexts(ch) {
  const out = [];
  const add = (where, s, { vocab = false } = {}) => {
    let t = String(s ?? '').replace(/\*\*|\*/g, '').replace(/___/g, ' ');
    if (!vocab) t = t.replace(/\([^()]*\)/g, ' ');
    for (const v of expand(t)) out.push([where, v]);
  };
  const item = (it, where) => {
    for (const a of list(it.answers)) add(where, a);
    for (const k of ['say', 'statement', 'model', 'start', 'correction']) if (typeof it[k] === 'string') add(where, it[k]);
    if (typeof it.text === 'string' && !(it.type === 'gap' && it.text.includes('→'))) add(where, it.text);
    for (const t of list(it.tokens)) add(where, t);
    for (const g of list(it.gaps)) for (const a of list(g.answers)) add(where, a);
    if (it.type === 'transform') add(where, String(it.prompt ?? '').replace(/^(?:\S+\s){0,4}\S+:\s/, ''));
    for (const st of list(it.steps)) item(st, where);
  };
  for (const v of ch.vocab ?? []) for (const k of ['sv', 'def', 'pl', 'plDef', 'ex']) if (v[k]) add(`H${ch.chapter} word list`, v[k], { vocab: true });
  for (const s of ch.sections ?? []) for (const ex of s.exercises ?? []) {
    if (ex.text) add(`H${ch.chapter} ${ex.id}`, ex.text);
    for (const it of ex.items ?? []) item(it, `H${ch.chapter} ${ex.id}${it.id ? ` ${it.id}` : ''}`);
  }
  return out;
}

/**
 * The mock exams (content/exams/, if this site has them) in the shape of chapters, so that they are checked too: the
 * texts, the sound, every option, and the tasks and example texts for writing and speaking.
 */
export function loadExams(repo) {
  const dir = path.join(repo, 'content', 'exams');
  if (!fs.existsSync(dir)) return [];
  const read = (f) => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8'));
  return fs.readdirSync(dir).filter((f) => f.endsWith('.yaml') && f !== 'format.yaml').sort().map(read).map((exam) => {
    const texts = (id, list) => ({ id, items: list.filter(Boolean).map((say) => ({ say })) });
    const exercises = Object.entries(exam.parts).flatMap(([id, part]) => {
      if (!Array.isArray(part)) return [texts(id, [part.theme, part.task, ...list(part.words), part.item?.model, ...list(part.tasks).flatMap((t) => [t.theme, ...t.points])])];
      return part.flatMap((s) => s.blocks.map((b) => {
        const own = b.items.flatMap((it) => [it.prompt, ...list(it.options)]);
        const ex = texts(`${id} ${s.id}`, [b.title, b.say, ...list(b.lines), ...(id === 'sprak' ? b.items.map((it) => it.prompt) : own)]);
        return { ...ex, text: b.text, items: [...ex.items, ...b.items.map(({ prompt: _, options: _o, ...it }) => it)] };
      }));
    });
    return { chapter: ` exam ${exam.id}`, sections: [{ exercises }] };
  });
}

/** Is hunspell with the Swedish dictionary available? */
export function hasHunspell() {
  const r = spawnSync('hunspell', ['-d', 'sv_SE', '-l', '-i', 'utf-8'], { input: 'hej\n', encoding: 'utf8' });
  return r.status === 0;
}

/** The words that hunspell does not know (one call for the whole list). */
export function misspelled(words) {
  const uniq = [...new Set(words)];
  if (!uniq.length) return new Set();
  const r = spawnSync('hunspell', ['-d', 'sv_SE', '-l', '-i', 'utf-8'], { input: `${uniq.join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`hunspell failed: ${r.stderr || r.error}`);
  return new Set(r.stdout.split('\n').filter(Boolean));
}

/** Base form per word according to hunspell (`-s`); words that the dictionary does not know are left out. */
export function stems(words) {
  const uniq = [...new Set(words)];
  const out = new Map();
  if (!uniq.length) return out;
  const r = spawnSync('hunspell', ['-d', 'sv_SE', '-s', '-i', 'utf-8'], {
    input: `${uniq.join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, LC_ALL: 'C.UTF-8' },
  });
  if (r.status !== 0) throw new Error(`hunspell failed: ${r.stderr || r.error}`);
  for (const line of r.stdout.split('\n')) {
    const [w, stem] = line.trim().split(/\s+/);
    if (w && stem && !out.has(w)) out.set(w, stem);
  }
  return out;
}

/**
 * Different words (base forms) in the material per chapter: [{ chapter, fresh, total }], cumulative.
 * Counts lower-case words that the dictionary knows (so no names and no words from stavning.txt).
 */
export function lemmaCounts(chapters, stem = stems) {
  const lemmaFirst = lemmaChapters(chapters, stem);
  let total = 0;
  return chapters.map((ch) => {
    const fresh = [...lemmaFirst.values()].filter((c) => c === ch.chapter).length;
    total += fresh;
    return { chapter: ch.chapter, fresh, total };
  });
}

/** Map of base form → the first chapter that has it in its material (see lemmaCounts). */
export function lemmaChapters(chapters, stem = stems) {
  const first = new Map();
  for (const ch of chapters) for (const [, t] of swedishTexts(ch)) {
    for (const w of t.match(WORD) ?? []) for (const p of w.toLowerCase().split('-')) if (p && !/\d/.test(p) && !first.has(p)) first.set(p, ch.chapter);
  }
  const s = stem([...first.keys()]);
  const lemmaFirst = new Map();
  for (const [w, c] of first) {
    const l = s.get(w);
    if (l && !(lemmaFirst.get(l) <= c)) lemmaFirst.set(l, c);
  }
  return lemmaFirst;
}

/** List of approved words (lower case); lines with # are comments. */
export function loadAllowed(file = path.join(root, 'content', 'stavning.txt')) {
  if (!fs.existsSync(file)) return new Set();
  return new Set(fs.readFileSync(file, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim().toLowerCase()).filter(Boolean));
}

/** Unknown words: Map of word → places. A word with a hyphen counts as its parts (sms-kod). */
export function unknownWords(chapters, allowed = new Set(), check = misspelled) {
  const found = [];
  for (const ch of chapters) for (const [where, t] of swedishTexts(ch)) {
    for (const w of t.match(WORD) ?? []) {
      for (const p of w.split('-').filter(Boolean)) if (!/\d/.test(p) && !allowed.has(p.toLowerCase())) found.push([p, where]);
    }
  }
  const bad = check(found.map(([w]) => w));
  const out = new Map();
  for (const [w, where] of found) {
    if (!bad.has(w)) continue;
    if (!out.has(w)) out.set(w, new Set());
    out.get(w).add(where);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = path.join(root, 'content', 'stavning.txt');
  const allowed = loadAllowed(file);
  const bad = unknownWords([...loadChapters(root), ...loadExams(root)], allowed);
  if (process.argv.includes('--write')) {
    const words = [...new Set([...allowed, ...[...bad.keys()].map((w) => w.toLowerCase())])].sort((a, b) => a.localeCompare(b, 'sv'));
    const head = '# Swedish words that the dictionary (hunspell sv_SE) does not know, but that have been checked and are right.\n'
      + '# One per line, lower case. See scripts/spelling.mjs; npm test fails on an unknown word that is not in here.\n';
    fs.writeFileSync(file, `${head}${words.join('\n')}\n`);
    console.log(`${words.length} words in ${path.relative(root, file)}.`);
  } else {
    for (const [w, where] of [...bad].sort((a, b) => a[0].localeCompare(b[0], 'sv'))) console.log(`${w}\t${[...where].slice(0, 3).join('; ')}`);
    console.log(`${bad.size} unknown words.`);
  }
}
