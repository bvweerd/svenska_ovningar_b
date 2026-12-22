// Words from the course material (for the word tiles: which words get a lower case letter).
import { expand } from '../check/normalize.js';

// Returns [words with a lower case letter in mid-sentence, names (capital letter in mid-sentence)].
export function knownWords(course) {
  const out = new Set();
  const names = new Set();
  const add = (pattern) => {
    const ws = expand(String(pattern))[0].split(/\s+/).slice(1);
    for (const w of ws) {
      const clean = w.replace(/[^\p{L}-]/gu, '');
      if (clean && clean === clean.toLowerCase()) out.add(clean);
      else if (clean) names.add(clean);
    }
  };
  const visit = (item) => {
    for (const a of item.answers ?? []) add(a);
    for (const a of item.correction?.answers ?? []) add(a);
    for (const g of item.gaps ?? []) for (const a of g.answers ?? []) add(a);
    (item.steps ?? []).forEach(visit);
  };
  for (const ch of course) for (const ex of ch.exercises ?? []) ex.items.forEach(visit);
  return [out, names];
}
