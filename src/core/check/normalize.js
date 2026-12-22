// Normalization of answers and expansion of answer patterns.

/**
 * Makes an answer comparable: Unicode normalization, unify typographic characters,
 * remove punctuation, collapse spaces and (by default) lower case.
 * caseSensitive: capital letters count, except the one of the first word.
 */
export function normalize(input, { caseSensitive = false } = {}) {
  const s = String(input ?? '')
    .normalize('NFC')
    .replace(/[‘’`´]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[.,!?;:"“”„«»()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Case sensitivity is about words in the middle of the sentence (days, months, languages). The capital
  // at the start does not count: word tiles always start with a lower case letter.
  return foldVariants(caseSensitive ? s.charAt(0).toLocaleUpperCase('sv') + s.slice(1) : s.toLocaleLowerCase('sv'));
}

// Spelling variants that are both correct (SAOL), so that every answer pattern accepts
// both automatically: "i dag" = "idag", "sade" = "sa", "lade" = "la", "ned" = "ner".
const TIME_WORDS = 'dag|går|morgon|kväll|morse|natt|övermorgon|förrgår';
const TIME_RE = new RegExp(`(^| )([iI]) (${TIME_WORDS})(?= |$)`, 'gu');
const PRET_RE = /(^| )([sSlL])ade(?= |$)/gu;
const NED_RE = /(^| )([nN])ed(?= |$)/gu;

function foldVariants(s) {
  return s.replace(TIME_RE, '$1$2$3').replace(PRET_RE, '$1$2a').replace(NED_RE, '$1$2er');
}

/**
 * Expands a pattern into all its variants.
 *   [text]   → optional
 *   {a|b}    → choice
 * Example: "[Nej, ]han {talar|pratar} inte" → 4 variants.
 */
export function expand(pattern) {
  const m = String(pattern).match(/\[([^[\]{}]*)\]|\{([^{}[\]]*)\}/);
  if (!m) return [String(pattern)];
  const before = pattern.slice(0, m.index);
  const after = pattern.slice(m.index + m[0].length);
  const options = m[1] !== undefined ? [m[1], ''] : m[2].split('|');
  return options.flatMap((o) => expand(before + o + after));
}

/** All normalized variants of a list of answer patterns. */
export function variants(answers, opts) {
  const list = [].concat(answers ?? []);
  return [...new Set(list.flatMap((a) => expand(a)).map((a) => normalize(a, opts)))];
}

/** The answer as shown to the user (first, most complete variant). */
export function displayAnswer(answers) {
  const first = [].concat(answers ?? [])[0];
  return first === undefined ? '' : expand(String(first))[0].replace(/\s+/g, ' ').trim();
}

/**
 * Other correct answers to show after a correct answer ("Ook goed: …", issue #91): the first variant
 * of each pattern, except the pattern that already covers the learner's answer. At most max.
 */
export function alsoCorrect(answers, input, opts, max = 2) {
  const n = normalize(input, opts);
  const out = [];
  for (const p of [].concat(answers ?? [])) {
    const all = expand(String(p));
    if (all.some((a) => normalize(a, opts) === n)) continue;
    const shown = all[0].replace(/\s+/g, ' ').trim();
    if (!out.some((o) => normalize(o, opts) === normalize(shown, opts))) out.push(shown);
  }
  return out.slice(0, max);
}

/**
 * The correct sentence as the learner gave it, neatly from the patterns (capitals, punctuation), or null if
 * no pattern covers the answer. For "Beluister de zin" after a correct answer (issue #99).
 */
export function matchedAnswer(answers, input, opts) {
  const n = normalize(input, opts);
  for (const p of [].concat(answers ?? [])) {
    const hit = expand(String(p)).find((a) => normalize(a, opts) === n);
    if (hit) return hit.replace(/\s+/g, ' ').trim();
  }
  return null;
}

export const tokens = (s) => s.split(' ').filter(Boolean);
