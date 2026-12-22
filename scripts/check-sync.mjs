// Checks that the code of this repo is equal to that of the other course repo
// (svenska_ovningar ⇄ svenska_ovningar_b), which must be next to it.
// Usage: npm run check-sync   (exit code 1 when there are differences)
//
// Must be equal: src/ (except src/config.js), tests/, scripts/, vite.config.js, playwright.config.js and package.json.
// The content (content/), index.html, the app icons (public/icons/), the Worker and src/config.js differ per site.
import fs from 'node:fs';
import path from 'node:path';

import { root, name, siblingName, sibling } from './sibling.mjs';

if (!fs.existsSync(sibling)) {
  // Asked for a specific directory (as CI does): not finding it must not count as equal.
  if (process.env.SIBLING_DIR) {
    console.error(`SIBLING_DIR does not exist: ${sibling}`);
    process.exit(1);
  }
  console.log(`Other course repo ${siblingName} not found next to ${name}; nothing to compare.`);
  process.exit(0);
}

const SHARED_DIRS = ['src', 'tests', 'scripts'];
const SHARED_FILES = ['vite.config.js', 'playwright.config.js', 'package.json'];
const PER_SITE = new Set(['src/config.js']);

function files(base, dir) {
  const full = path.join(base, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full, { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    return e.isDirectory() ? files(base, rel) : [rel];
  });
}

const read = (base, rel) => {
  const p = path.join(base, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : null;
};

const all = new Set([
  ...SHARED_DIRS.flatMap((d) => [...files(root, d), ...files(sibling, d)]),
  ...SHARED_FILES,
]);
const problems = [];
for (const rel of [...all].sort()) {
  if (PER_SITE.has(rel)) continue;
  const a = read(root, rel);
  const b = read(sibling, rel);
  if (a === null) problems.push(`missing here:        ${rel}`);
  else if (b === null) problems.push(`missing in ${siblingName}: ${rel}`);
  else if (a !== b) problems.push(`different:           ${rel}`);
}

if (problems.length) {
  console.error(`${name} and ${siblingName} are not in sync:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`${name} and ${siblingName} are in sync.`);
