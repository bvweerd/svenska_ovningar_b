// Gives every question in content/chapters/*.yaml without an id a short, fixed id.
// Usage: npm run ids   (safe to run again: existing ids stay)
//
// The progress of users is tied to chapter + exercise + id. So never change an id.
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import * as yaml from 'js-yaml';

const dir = path.resolve(import.meta.dirname, '..', 'content', 'chapters');
const ITEMS = /^ {8}items:\s*$/; // the list of questions of an exercise
const ITEM = /^ {10}- /; // one question in that list

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function newId(used) {
  for (;;) {
    // randomInt picks without modulo bias (code scanning: "biased random numbers").
    const id = Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    if (!used.has(id) && !/^\d+$/.test(id)) {
      used.add(id);
      return id;
    }
  }
}

let added = 0;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()) {
  const full = path.join(dir, file);
  const raw = fs.readFileSync(full, 'utf8');
  // Windows checkouts (core.autocrlf) have CRLF: split loosely and write back the same line ending,
  // otherwise the regexes below with $ do not match and every question gets a second id.
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);
  const used = new Set([...raw.matchAll(/\bid: ([a-z0-9]{4})\b/g)].map((m) => m[1]));
  const before = added;
  let inItems = false;
  const out = [];
  for (const line of lines) {
    if (ITEMS.test(line)) inItems = true;
    else if (line.trim() && !line.startsWith(' '.repeat(9))) inItems = false;
    if (inItems && ITEM.test(line)) {
      const flow = line.match(/^( {10}- )\{ (.*)$/);
      if (flow && !/^id: /.test(flow[2])) {
        out.push(`${flow[1]}{ id: ${newId(used)}, ${flow[2]}`);
        added++;
        continue;
      }
      if (!flow && !/^ {10}- id: /.test(line)) {
        out.push(`          - id: ${newId(used)}`, `            ${line.slice(12)}`);
        added++;
        continue;
      }
    }
    out.push(line);
  }
  const text = out.join(eol);
  // Check: every question of every exercise now has an id.
  const data = yaml.load(text);
  for (const s of data.sections ?? []) for (const ex of s.exercises ?? []) for (const it of ex.items ?? []) {
    if (!it.id) throw new Error(`${file} / ${ex.id}: question without an id (unexpected layout?)`);
  }
  if (added > before) fs.writeFileSync(full, text); // nothing changed: do not rewrite the file
}
console.log(`${added} ids added.`);
