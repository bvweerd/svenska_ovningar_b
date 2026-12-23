// Entering sentences with word tiles instead of typing (handy on a phone).
// A sentence field returns { el, value(), reveal(text), mark(ok), lock(), focus() }, so that the item types do not
// need to know whether the user types or taps.
import { h, isTouch } from '../dom.js';
import { displayAnswer, expand } from '../../core/check/normalize.js';
import { shuffle } from '../../core/content/build.js';
import { draggable, dropIndex, inside } from './drag.js';
import { getPref, setPref } from '../../app/progress.js';

const MIN_WORDS = 3; // shorter answers are always typed
const MAX_DISTRACTORS = 3;

/** 'tiles', 'type' or 'auto' (tiles on a touchscreen). */
export const getInputMode = () => getPref('input', 'auto');
export const setInputMode = (m) => setPref('input', m);

/** typed: this question is about writing the words yourself; tiles only if the learner chose them. */
function useTiles({ typed } = {}) {
  const mode = getInputMode();
  if (mode === 'tiles') return true;
  if (mode === 'type') return false;
  return !typed && isTouch();
}

// The first word gets a small letter, so that the capital does not give away which word comes first. Except names:
// words that have a capital in the middle of a sentence in the course.
let lowerWords = new Set();
let names = new Set();
export function setKnownWords(words, nameWords = []) {
  lowerWords = new Set(words);
  names = new Set(nameWords);
}
const lowerFirst = (w) => (names.has(w) ? w : w.toLowerCase());

const strip = (w) => w.replace(/^[„”"'«(]+|[.,!?;:…”"'»)]+$/g, '');
const words = (s) => s.split(/\s+/).map(strip).filter(Boolean);

/**
 * The tiles for an answer: the words of the first answer, without the optional parts [..].
 * Otherwise you could place half of an optional part ("så" without "mycket") and your sentence would be wrong.
 */
export function answerTiles(answers) {
  const ws = words(tileAnswer(answers));
  if (ws.length) ws[0] = lowerFirst(ws[0]);
  return ws;
}

/**
 * The correct answer as you build it with the tiles: the first answer without the optional parts [..].
 * The tile field shows this after an error, so that you do not see a word that was not there as a tile.
 */
export function tileAnswer(answers) {
  const first = String([].concat(answers ?? [])[0] ?? '');
  let depth = 0;
  let core = '';
  for (const c of first) {
    if (c === '[') depth++;
    else if (c === ']') depth = Math.max(0, depth - 1);
    else if (!depth) core += c;
  }
  core = core.replace(/\s+([,.!?])/g, '$1').replace(/\s+/g, ' ').trim();
  return displayAnswer(core && words(core).length ? [core] : answers);
}

/**
 * Distractors: words from the listed wrong answers and from the source sentence that do not occur in the correct
 * answer.
 */
export function distractorTiles(spec, { source } = {}) {
  // If capitals matter (caseSensitive), "Måndag" next to "måndag" is in fact a good distractor.
  const keyOf = (w) => (spec.caseSensitive ? w : w.toLowerCase());
  const inAnswer = new Set(words(displayAnswer(spec.answers)).map(keyOf));
  const pool = [];
  for (const f of spec.feedback ?? []) {
    for (const m of [].concat(f.match ?? [], f.contains ?? [])) pool.push(...words(expand(m)[0]));
  }
  if (source) pool.push(...words(source.replace(/\*\*|\*|”|”/g, '')));
  const seen = new Set();
  const out = [];
  for (const w of pool) {
    const key = keyOf(w);
    if (inAnswer.has(key) || seen.has(key) || w.length < 2) continue;
    seen.add(key);
    out.push(!spec.caseSensitive && lowerWords.has(key) && !names.has(w) ? key : w);
  }
  return out.slice(0, MAX_DISTRACTORS);
}

export const isSentence = (answers) => words(displayAnswer(answers)).length >= MIN_WORDS;

// Sentence fields on the page that can still switch along when you choose "Liever typen" or "Liever woordtegels".
const live = new Set();

/**
 * Input field for a sentence. spec: { answers, feedback? }.
 * opts: { label, source (source sentence for distractors), prefill, typed (see useTiles), onComplete, textInput(spec, opts) }
 */
export function sentenceInput(spec, opts) {
  const wrap = h('div', { class: 'sentence-input' });
  let impl;
  let locked = false;
  const build = () => {
    impl = useTiles(opts) && isSentence(spec.answers) ? tileImpl(spec, opts) : typedImpl(spec, opts);
    const switchLink = isSentence(spec.answers)
      ? h('button', {
          type: 'button',
          class: 'link-btn input-switch',
          onclick: () => {
            setInputMode(impl.kind === 'tiles' ? 'type' : 'tiles');
            build();
            impl.focus();
            // The choice also applies to the other questions on this page where you have not filled in anything
            // yet.
            for (const other of live) other.follow();
          },
        }, impl.kind === 'tiles' ? 'Liever typen' : 'Liever woordtegels')
      : null;
    wrap.replaceChildren(impl.el, switchLink ?? '');
  };
  build();
  const self = {
    follow() {
      if (!wrap.isConnected) return void live.delete(self);
      if (locked || impl.kind === (useTiles(opts) ? 'tiles' : 'type')) return;
      if ((impl.value() ?? '').trim() !== (opts.prefill ?? '').trim()) return; // already filled in: leave it
      build();
    },
  };
  if (isSentence(spec.answers)) live.add(self);
  return {
    el: wrap,
    get kind() { return impl.kind; },
    value: () => impl.value(),
    reveal: (text) => impl.reveal(text),
    mark: (ok) => impl.mark(ok),
    lock: () => {
      locked = true;
      live.delete(self);
      impl.lock();
      // Make it invisible instead of removing it, so that the buttons below do not shift.
      const sw = wrap.querySelector('.input-switch');
      if (sw) {
        sw.style.visibility = 'hidden';
        sw.disabled = true;
      }
    },
    focus: () => impl.focus(),
  };
}

function typedImpl(spec, opts) {
  const input = opts.textInput(spec, { wide: true, label: opts.label });
  if (opts.prefill) input.value = opts.prefill;
  return {
    kind: 'type',
    el: input,
    value: () => input.value,
    reveal(text) {
      input.value = text;
      input.classList.add('revealed');
    },
    mark(ok) {
      input.classList.toggle('ok', ok === true);
      input.classList.toggle('bad', ok === false);
    },
    lock() { input.disabled = true; },
    focus() {
      input.focus();
      if (opts.prefill) input.setSelectionRange(input.value.length, input.value.length);
    },
  };
}

/**
 * Building a sentence with word tiles, shared by translating (tiles) and sentence building.
 * - A chosen tile leaves an empty space in the bank, so that the other tiles do not move under your finger.
 * - An insertion cursor in the sentence (at the end by default): tap between two words to continue there. Tapping
 *   a word in the sentence removes it. On a word in the sentence ←/→ move the word, Delete/Backspace removes it.
 * - Tiles can also be dragged (drag.js): to a position in the sentence, or out of the sentence.
 * - Nothing is checked automatically: onComplete only reports that all words are placed.
 * opts: { tiles: [{ t }], start (fixed text at the front), label, placeholder, needed (number of words of a
 * complete sentence), sample (the words of the correct sentence, to measure the height), onComplete }
 */
export function tileBoard(opts) {
  const all = opts.tiles;
  let chosen = [];
  let cursor = 0;
  let locked = false;
  const line = h('div', { class: 'chips line', lang: 'sv', role: 'group', 'aria-label': opts.label ?? 'Jouw zin' });
  const bank = h('div', { class: 'chips bank', lang: 'sv', role: 'group', 'aria-label': 'Woorden' });
  const live = h('p', { class: 'sr-only', 'aria-live': 'polite' });
  const say = (text) => { live.textContent = text; };

  /** After every change; true if the sentence is complete (then Controleer gets the focus). */
  const changed = () => {
    line.classList.remove('ok', 'bad');
    draw();
    if (chosen.length !== opts.needed || !opts.onComplete) return false;
    opts.onComplete();
    return true;
  };
  const remove = (i, { refocus = true } = {}) => {
    const [c] = chosen.splice(i, 1);
    if (i < cursor) cursor--;
    say(`„${c.t}” weggehaald.`);
    changed();
    if (refocus) (line.querySelectorAll('.chip:not(.fixed)')[Math.min(i, chosen.length - 1)] ?? bankFirst())?.focus({ preventScroll: true });
  };
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= chosen.length) return;
    [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
    if (cursor === i + 1 || cursor === j + 1) cursor = Math.max(i, j) + 1;
    say(`„${chosen[j].t}” staat nu op plaats ${j + 1} van ${chosen.length}.`);
    changed();
    line.querySelectorAll('.chip:not(.fixed)')[j]?.focus({ preventScroll: true });
  };
  const slot = (pos) => h('button', {
    type: 'button',
    class: `slot${pos === chosen.length ? ' end' : ''}`,
    disabled: locked,
    'aria-pressed': String(pos === cursor),
    'aria-label': pos < chosen.length ? `Invoegen vóór „${chosen[pos].t}”` : 'Invoegen aan het eind',
    onclick: () => {
      cursor = pos;
      say(pos < chosen.length ? `Volgende woord komt vóór „${chosen[pos].t}”.` : 'Volgende woord komt aan het eind.');
      draw();
      bankFirst()?.focus({ preventScroll: true });
    },
  });
  const bankFirst = () => bank.querySelector('.chip:not(.used):not(:disabled)');

  // ---------- Dragging ----------
  const lineChips = (except) => [...line.querySelectorAll('.chip:not(.fixed)')].filter((c) => c !== except);
  const showDrop = (except) => (p) => {
    const at = inside(line, p) ? dropIndex(lineChips(except), p) : -1;
    line.querySelectorAll('.slot').forEach((s, k) => s.classList.toggle('drop', k === at));
    line.classList.toggle('drop-out', at === -1 && !!except);
  };
  const endDrag = () => {
    line.querySelectorAll('.slot.drop').forEach((s) => s.classList.remove('drop'));
    line.classList.remove('drop-out');
  };
  /** Tile from the sentence (position i) released at p: move it within the sentence, or remove it. */
  const dropFromLine = (i, el) => (p) => {
    if (!inside(line, p)) return remove(i, { refocus: false });
    const to = dropIndex(lineChips(el), p);
    const [c] = chosen.splice(i, 1);
    chosen.splice(to, 0, c);
    cursor = chosen.length;
    say(`„${c.t}” staat nu op plaats ${to + 1} van ${chosen.length}.`);
    changed();
  };
  /** Tile from the bank released at p: insert it at that position in the sentence. */
  const dropFromBank = (c) => (p) => {
    if (!inside(line, p) || chosen.includes(c)) return;
    const to = dropIndex(lineChips(), p);
    chosen.splice(to, 0, c);
    cursor = chosen.length;
    say(`„${c.t}” ingevoegd op plaats ${to + 1} van ${chosen.length}.`);
    changed();
  };

  // Correct answer shown (reveal): stays, even if lock() redraws the line afterwards.
  let revealedText = null;

  function draw() {
    if (revealedText !== null) {
      line.replaceChildren(h('span', { class: 'chip revealed' }, revealedText));
      line.classList.remove('has-cursor', 'ok', 'bad');
      line.style.minHeight = '';
      bank.replaceChildren();
      bank.hidden = true; // no empty space where the tiles were
      return;
    }
    const kids = [];
    if (opts.start) kids.push(h('span', { class: 'chip fixed' }, opts.start));
    chosen.forEach((c, i) => {
      let chip;
      kids.push(slot(i), chip = h('button', {
        type: 'button',
        class: 'chip',
        disabled: locked,
        'aria-label': `${c.t}, plaats ${i + 1}. Tik om weg te halen.`,
        onclick: () => remove(i),
        onkeydown: (e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            move(i, e.key === 'ArrowLeft' ? -1 : 1);
          } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            remove(i);
          }
        },
      }, c.t));
      draggable(chip, { disabled: () => locked, onMove: showDrop(chip), onDrop: dropFromLine(i, chip), onEnd: endDrag });
    });
    if (chosen.length || opts.start) kids.push(slot(chosen.length));
    if (!chosen.length && !opts.start) kids.push(h('span', { class: 'placeholder' }, opts.placeholder ?? 'Tik de woorden aan in de goede volgorde.'));
    line.replaceChildren(...kids);
    line.classList.toggle('has-cursor', chosen.length > 0 && cursor < chosen.length);
    // Used tiles stay as an empty space: the bank does not shift.
    bank.replaceChildren(...all.map((c) => {
      const used = chosen.includes(c);
      const chip = h('button', {
        type: 'button',
        class: `chip${used ? ' used' : ''}`,
        disabled: locked || used,
        'aria-hidden': used ? 'true' : null,
        tabindex: used ? '-1' : null,
        onclick: () => {
          if (chosen.includes(c)) return;
          chosen.splice(cursor, 0, c);
          cursor++;
          say(cursor < chosen.length ? `„${c.t}” ingevoegd op plaats ${cursor} van ${chosen.length}.` : '');
          if (!changed()) bankFirst()?.focus({ preventScroll: true });
        },
      }, c.t);
      if (!used) draggable(chip, { disabled: () => locked, onMove: showDrop(null), onDrop: dropFromBank(c), onEnd: endDrag });
      return chip;
    }));
  }
  draw();

  // The sentence line gets the height of the full sentence at once, so that it does not grow while you place
  // tiles. Measured with an invisible copy of the correct sentence (or else the longest tiles).
  const el = h('div', { class: 'tiles' }, line, bank, live);
  const sample = opts.sample ?? [...all].sort((a, b) => b.t.length - a.t.length).slice(0, opts.needed ?? all.length).map((c) => c.t);
  let fittedWidth = 0;
  const fitLine = () => {
    const width = line.offsetWidth;
    if (locked || revealedText !== null || !width || width === fittedWidth) return;
    fittedWidth = width;
    const probe = h('div', { class: 'chips line', 'aria-hidden': 'true', style: `position: absolute; visibility: hidden; width: ${width}px` },
      opts.start ? h('span', { class: 'chip fixed' }, opts.start) : null,
      ...sample.flatMap((t) => [h('span', { class: 'slot' }), h('span', { class: 'chip' }, t)]),
      h('span', { class: 'slot end' }));
    el.append(probe);
    line.style.minHeight = `${probe.offsetHeight}px`;
    probe.remove();
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(fitLine).observe(line);

  return {
    el,
    tokens: () => chosen.map((c) => c.t),
    reveal(text) {
      revealedText = text;
      draw();
    },
    mark(ok) {
      if (revealedText !== null) return;
      line.classList.toggle('ok', ok === true);
      line.classList.toggle('bad', ok === false);
    },
    lock() {
      locked = true;
      draw();
    },
    focus() {
      bankFirst()?.focus({ preventScroll: true });
    },
  };
}

/**
 * A fixed opening (spec.tileStart, e.g. "Klockan är" at the clock) is a fixed tile at the front if the first
 * answer starts with that opening as an optional part. This way the learner cannot place half of it.
 */
export function tileStart(spec) {
  const first = String([].concat(spec.answers ?? [])[0] ?? '');
  const pat = spec.tileStart ? `[${spec.tileStart} ]` : null;
  return pat && first.startsWith(pat) ? { start: spec.tileStart, body: [first.slice(pat.length)] } : { start: null, body: spec.answers };
}

function tileImpl(spec, opts) {
  const { start, body } = tileStart(spec);
  const answer = answerTiles(body);
  const tiles = shuffle([...answer, ...distractorTiles(spec, { source: opts.source })].map((t, i) => ({ t, i })));
  const board = tileBoard({ tiles, start, label: opts.label, placeholder: opts.placeholder, needed: answer.length, sample: answer, onComplete: opts.onComplete });
  return {
    kind: 'tiles',
    el: board.el,
    value: () => [start, ...board.tokens()].filter(Boolean).join(' '),
    // If the app shows the first correct answer, then without optional parts: exactly the tiles that were there.
    reveal: (text) => board.reveal(text === displayAnswer(spec.answers) ? tileAnswer(spec.answers) : text),
    mark: board.mark,
    lock: board.lock,
    focus: board.focus,
  };
}
