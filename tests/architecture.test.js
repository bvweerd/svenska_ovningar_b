// Guards the layer rules from ARCHITECTURE.md (in svenska_ovningar).
//
//   core < platform < app < ui < main.js      (config.js is allowed everywhere)
//
// A module only imports from the same or a lower layer. core/ also runs in Node: no
// window, document, localStorage, navigator or fetch. localStorage only in platform/storage.js.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const SRC = path.join(root, 'src');
const RANK = { core: 0, platform: 1, app: 2, ui: 3, main: 4 };

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full) : e.name.endsWith('.js') ? [full] : [];
  });
}

const rel = (f) => path.relative(SRC, f).split(path.sep).join('/');
const all = files(SRC).map(rel).sort();

/** Layer of a file: the first folder (core/, platform/, app/, ui/), or main.js / config.js. */
function layer(f) {
  if (f === 'main.js') return 'main';
  if (f === 'config.js') return 'config';
  const top = f.split('/')[0];
  return top in RANK ? top : null;
}

function imports(f) {
  const src = fs.readFileSync(path.join(SRC, f), 'utf8');
  return [...src.matchAll(/(?:^|\n)\s*(?:import|export)[^'"`;]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)]
    .map((m) => m[1] ?? m[2])
    .map((p) => path.posix.normalize(path.posix.join(path.posix.dirname(f), p)))
    .filter((p) => p.endsWith('.js') && !p.startsWith('..'));
}

const graph = Object.fromEntries(all.map((f) => [f, imports(f)]));

describe('architecture', () => {
  it('every file in src/ belongs to a layer', () => {
    expect(all.filter((f) => !layer(f))).toEqual([]);
  });

  it('imports only go to the same or a lower layer', () => {
    const bad = [];
    for (const [f, deps] of Object.entries(graph)) {
      for (const d of deps) {
        const a = layer(f);
        const b = layer(d);
        if (b === 'config' || !a || !b) continue;
        if (a === 'config' || RANK[b] > RANK[a]) bad.push(`${f} -> ${d}`);
      }
    }
    expect(bad.sort()).toEqual([]);
  });

  it('no import cycles', () => {
    const cycles = [];
    const done = new Set();
    const stack = [];
    const visit = (n) => {
      const i = stack.indexOf(n);
      if (i >= 0) return cycles.push([...stack.slice(i), n].join(' > '));
      if (done.has(n)) return;
      stack.push(n);
      for (const m of graph[n] ?? []) visit(m);
      stack.pop();
      done.add(n);
    };
    all.forEach(visit);
    expect(cycles).toEqual([]);
  });

  it('core/ does not use the browser', () => {
    const bad = all.filter((f) => layer(f) === 'core').filter((f) => {
      const src = fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      return /\b(window|document|localStorage|sessionStorage|navigator|fetch|location)\b\s*[.(]/.test(src);
    });
    expect(bad).toEqual([]);
  });

  it('localStorage only in platform/storage.js', () => {
    const bad = all.filter((f) => f !== 'platform/storage.js')
      .filter((f) => /\blocalStorage\b/.test(fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\/\/.*$/gm, '')));
    expect(bad).toEqual([]);
  });

  it('no file above 400 lines', () => {
    const big = all.map((f) => [f, fs.readFileSync(path.join(SRC, f), 'utf8').split('\n').length])
      .filter(([, n]) => n > 400).map(([f]) => f);
    expect(big).toEqual([]);
  });
});
