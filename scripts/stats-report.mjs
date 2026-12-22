// Which questions and exercises often go wrong? Reads the anonymous events from GoatCounter
// (see ARCHITECTURE.md, "Statistics") and puts right, wrong and viewed side by side per question.
//
// Usage: GOATCOUNTER_TOKEN=<token with read rights> npm run stats [-- --min 5 --top 30 --start 2026-11-01]
//   --min    only questions with at least this many attempts (default 5)
//   --top    this many lines per list (default 30)
//   --start  only events from this date (default: 2026-11-01, before the first measurement)
// Create a token in GoatCounter under Settings → API (permissions: read statistics).
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';
import { GOATCOUNTER_CODE, PATH_PREFIX } from '../src/config.js';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const MIN = Number(opt('min', 5));
const TOP = Number(opt('top', 30));
const START = opt('start', null);

const token = process.env.GOATCOUNTER_TOKEN;
if (!token) {
  console.error('Set GOATCOUNTER_TOKEN (GoatCounter → Settings → API, permissions: read statistics).');
  process.exit(1);
}
const BASE = `https://${GOATCOUNTER_CODE}.goatcounter.com/api/v0`;

async function get(url) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    if (res.ok) return res.json();
    if (res.status !== 429 && res.status < 500) throw new Error(`GoatCounter: ${res.status} ${await res.text()}`);
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
  }
  throw new Error('GoatCounter does not respond');
}

/**
 * All paths with their counts, added up over time periods. The API gives 100 paths per request; the next
 * page excludes the previous paths (exclude_paths). With thousands of paths that URL gets too long, so this asks
 * per day, and a day with very many paths in two halves. (Paging through the list /paths is not reliable.)
 */
const MAX_EXCLUDE = 500;
async function hitsIn(from, to) {
  const hits = [];
  for (;;) {
    if (hits.length >= MAX_EXCLUDE && to - from > 7200000) {
      const mid = from + Math.floor((to - from) / 7200000) * 3600000;
      return [...await hitsIn(from, mid), ...await hitsIn(mid, to)];
    }
    const params = new URLSearchParams({ limit: '100', start: new Date(from).toISOString(), end: new Date(to).toISOString() });
    if (hits.length) params.set('exclude_paths', hits.map((h) => h.path_id).join(','));
    const data = await get(`${BASE}/stats/hits?${params}`);
    hits.push(...(data.hits ?? []));
    if (!data.more || !data.hits?.length) return hits;
  }
}
async function allHits() {
  const DAY = 86400000;
  const first = Date.parse(`${START || '2026-11-01'}T00:00:00Z`);
  const total = new Map();
  for (let t = first; t < Date.now(); t += DAY) {
    for (const h of await hitsIn(t, t + DAY)) {
      const row = total.get(h.path_id) ?? { ...h, count: 0 };
      row.count += h.count;
      total.set(h.path_id, row);
    }
  }
  return [...total.values()];
}

// Questions from the content, so that the report shows the text and not only an id.
const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'content', 'chapters');
const questions = new Map();
const describe = (it) => it.prompt ?? it.text ?? it.statement ?? it.sentence ?? it.say ?? it.steps?.[0]?.prompt ?? it.steps?.[0]?.text ?? it.options?.join(', ') ?? '';
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.yaml'))) {
  const ch = yaml.load(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const s of ch.sections ?? []) for (const ex of s.exercises ?? []) for (const it of ex.items ?? []) {
    if (it.id) questions.set(`${ch.chapter}/${ex.id}/${it.id}`, String(describe(it)).replace(/\s+/g, ' ').slice(0, 70));
  }
}

const prefix = PATH_PREFIX.replace(/^\//, '');
const own = (p) => {
  const q = p.replace(/^\//, '');
  if (prefix) return q.startsWith(`${prefix}/`) ? q.slice(prefix.length + 1) : null;
  return /^(vraag|oefening|werkwoord|toets|spel|luisteren|melding|nieuw|herhaling)\//.test(q) ? q : null;
};

const hits = (await allHits()).filter((h) => h.event).map((h) => ({ path: own(h.path), count: h.count })).filter((h) => h.path);

const perQ = new Map();
const perEx = new Map();
const add = (map, key, field, n) => {
  const row = map.get(key) ?? { goed: 0, fout: 0, bekeken: 0 };
  row[field] += n;
  map.set(key, row);
};
for (const { path: p, count } of hits) {
  let m = p.match(/^vraag\/(\d+)\/([^/]+)\/(.+)\/(goed|fout|bekeken)$/);
  if (m) {
    add(perQ, `${m[1]}/${m[2]}/${m[3]}`, m[4], count);
    add(perEx, `${m[1]}/${m[2]}`, m[4], count);
    continue;
  }
  m = p.match(/^werkwoord\/([^/]+)\/(.+)\/(goed|fout|bekeken)$/);
  if (m) add(perQ, `werkwoord/${m[2]} (${m[1]})`, m[3], count);
}

const total = (r) => r.goed + r.fout + r.bekeken;
const hard = (r) => (r.fout + r.bekeken) / total(r);
const pct = (x) => `${Math.round(x * 100)}%`.padStart(4);
const table = (title, map, label) => {
  const rows = [...map].filter(([, r]) => total(r) >= MIN).sort((a, b) => hard(b[1]) - hard(a[1]) || total(b[1]) - total(a[1])).slice(0, TOP);
  console.log(`\n${title} (at least ${MIN} attempts; hard = wrong or answer viewed)`);
  if (!rows.length) return console.log('  (not enough data yet)');
  for (const [key, r] of rows) console.log(`  ${pct(hard(r))}  ${String(total(r)).padStart(4)}×  ${key}${label(key) ? `  „${label(key)}”` : ''}`);
};

const sum = (map) => [...map.values()].reduce((s, r) => s + total(r), 0);
console.log(`GoatCounter ${GOATCOUNTER_CODE}${prefix ? ` (path ${prefix}/)` : ''}${START ? ` from ${START}` : ''}: ${sum(perQ)} answers to ${perQ.size} questions.`);
const fresh = hits.filter((h) => h.path.startsWith('nieuw/'));
if (fresh.length) {
  const n = (h) => h.count;
  const existing = fresh.filter((h) => h.path === 'nieuw/al-bezig').reduce((t, h) => t + n(h), 0);
  const months = fresh.filter((h) => h.path !== 'nieuw/al-bezig').sort((a, b) => a.path.localeCompare(b.path));
  console.log(`Browsers (counted once, not per person): ${existing + months.reduce((t, h) => t + n(h), 0)}, of which ${existing} were already active when the count began; new per month: ${months.map((h) => `${h.path.slice(6)} ${n(h)}`).join(', ') || 'none yet'}.`);
}
table('Hardest exercises', perEx, () => '');
table('Hardest questions', perQ, (k) => questions.get(k));

// Review: per kind and box (before the answer) how many were still right. This shows whether the waiting times fit.
const perBox = new Map();
for (const { path: p, count } of hits) {
  // Old path without a question (until December 2026) counted per visit, not per answer: skip it.
  const m = p.match(/^herhaling\/(woord|overig)\/doos-(\d+)\/(goed|fout|bekeken)\/.+$/);
  if (m) add(perBox, `${m[1]} box ${m[2]}`, m[3], count);
}
if (perBox.size) {
  console.log('\nReview: right the first time per box (before the answer):');
  for (const [k, r] of [...perBox].sort(([a], [b]) => a.localeCompare(b, 'nl', { numeric: true }))) console.log(`  ${pct(r.goed / total(r))} right  ${String(total(r)).padStart(4)}×  ${k}`);
}

// Per browser per day: how much was ready when the review was first opened?
const open = hits.filter((h) => /^herhaling\/klaar-bij-openen\//.test(h.path));
if (open.length) {
  const n = open.reduce((t, h) => t + h.count, 0);
  console.log(`\nReview opened (browser days: ${n}), this much was ready:`);
  for (const h of open.sort((a, b) => parseInt(a.path.split('/').pop().replace(/\D+/, ''), 10) - parseInt(b.path.split('/').pop().replace(/\D+/, ''), 10))) {
    console.log(`  ${pct(h.count / n)}  ${String(h.count).padStart(4)}×  ${h.path.split('/').pop()}`);
  }
}

const voice = hits.filter((h) => h.path.startsWith('luisteren/status/'));
if (voice.length) {
  console.log('\nReading aloud (status per device):');
  for (const h of voice.sort((a, b) => b.count - a.count)) console.log(`  ${String(h.count).padStart(4)}×  ${h.path.slice('luisteren/status/'.length)}`);
}
