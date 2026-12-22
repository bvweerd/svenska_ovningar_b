// Writing yourself: gaps, translating, transforming, table, find the mistake and free writing.
import { displayAnswer } from '../check/normalize.js';
import { stripHints, cutLabel } from './spoken.js';

const answersSpoken = (item) => (item.answers?.length ? displayAnswer(item.answers) : null);

/** Hint: the start of the correct answer (first word), without giving away the whole answer. */
export function firstWords(answers) {
  const ws = displayAnswer(answers).split(/\s+/).filter(Boolean);
  return ws.length > 1 ? `Het antwoord begint met „${ws[0]} …”.` : null;
}

/** Hint for a word or phrase with an article or "att" (en hosta, att klä på sig): the first letters of the word itself. */
export function wordHint(answers) {
  const w = displayAnswer(answers);
  if (!w || !(/^(en|ett|att) \S/.test(w) || !/\s/.test(w))) return null;
  const rest = w.replace(/^(en|ett|att) /, '');
  return `${/\s/.test(rest) ? 'Het antwoord' : 'Het Zweedse woord'} ${firstLetters(answers)}.`;
}

/**
 * First letters of a word, as "begint met „x…”". We skip an article or "att" before it (it gives away
 * en/ett). A word of 1–2 letters would already be given away by its first letter: then only the length.
 */
export function firstLetters(answers) {
  const w = displayAnswer(answers).replace(/^(en|ett|att) (?=\S)/, '');
  if (!w) return null;
  const word = w.split(/\s+/)[0];
  if (word.length <= 2 && !/\s/.test(w)) return `heeft ${word.length === 1 ? 'één letter' : 'twee letters'}`;
  return `begint met „${w.slice(0, w.length > 6 ? 2 : 1)}…”`;
}

export const gap = {
  type: 'gap',
  name: 'invullen',
  produce: true,
  selfChecking: (item) => (item.gaps ?? []).every((g) => g.options),
  validate(item, err) {
    if (typeof item.text !== 'string') return err('gap heeft een tekst nodig');
    const holes = (item.text.match(/___/g) ?? []).length;
    if (!holes) err('gap-tekst bevat geen ___');
    if (holes !== item.gaps?.length) err(`gap: ${holes} gaten maar ${item.gaps?.length ?? 0} antwoorden`);
    item.gaps?.forEach((g, i) => {
      if (!g.answers?.length) err(`gap ${i + 1} heeft geen antwoorden`);
      if (g.options && !g.answers?.every((a) => g.options.includes(a))) err(`gap ${i + 1}: antwoord staat niet tussen de opties`);
    });
  },
  answerPart: (item) => ['gap', (item.gaps ?? []).map((g) => g.answers)],
  // No automatic hint with first letters: with a base word in brackets it repeated the base word or gave
  // away exactly the difficult form (äta → å…), with a small choice it gave away the answer.
  // A gap exercise gets a rule hint (`help`, also at exercise level).
  spoken(item) {
    if (/→|___.*:/.test(item.text) || item.noSpeak) return null;
    const parts = cutLabel(item.text).split('___');
    return stripHints(parts.map((p, i) => p + (i < item.gaps.length ? displayAnswer(item.gaps[i].answers) : '')).join(''));
  },
};

export const translate = {
  type: 'translate',
  name: 'vertalen',
  produce: true,
  dictation: true,
  answerSentence: true,
  validate(item, err) {
    if (!item.prompt || !item.answers?.length) err('translate heeft prompt en antwoorden nodig');
  },
  spoken: answersSpoken,
  hint: (item) => wordHint(item.answers) ?? firstWords(item.answers),
};

export const transform = {
  type: 'transform',
  name: 'omvormen',
  produce: true,
  dictation: true,
  answerSentence: true,
  validate(item, err) {
    if (!item.prompt || !item.answers?.length) err('transform heeft prompt en antwoorden nodig');
  },
  spoken: answersSpoken,
  hint: (item) => firstWords(item.answers),
};

export const table = {
  type: 'table',
  name: 'tabel',
  validate(item, err) {
    if (!item.columns?.length || !item.rows?.length) err('table heeft kolommen en rijen nodig');
    item.rows?.forEach((r, i) => {
      if (!Array.isArray(r)) err(`tabelrij ${i + 1} is geen lijst`);
      else if (r.length !== item.columns?.length) err(`tabelrij ${i + 1} heeft ${r.length} cellen, verwacht ${item.columns?.length ?? 0}`);
    });
  },
  answerPart: (item) => ['table', (item.rows ?? []).map((r) => r.map((c) => (c && typeof c === 'object' ? c.answers : c)))],
};

export const findError = {
  type: 'findError',
  name: 'zoek de fout',
  produce: true,
  answerSentence: true,
  selfChecking: () => true,
  validate(item, err) {
    const n = (item.sentence ?? '').split(' ').length;
    if (!item.sentence || !item.answers?.length) err('findError heeft sentence en answers nodig');
    if (!Array.isArray(item.wrong) || !item.wrong.length || item.wrong.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) err('findError: wrong moet geldige woordnummers bevatten');
  },
  answerPart: (item) => ['findError', item.sentence, item.wrong, item.answers],
  spoken: answersSpoken,
};

/** Free writing: the app does not grade it (does not count for progress, review or tests). */
export const free = {
  type: 'free',
  name: 'schrijven',
  produce: true,
  gradable: false,
  validate(item, err) {
    if (!item.prompt) err('free heeft een prompt nodig');
  },
  answerPart: () => ['free'],
};
