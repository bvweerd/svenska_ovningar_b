// Shared building blocks for the renderers per item type (see index.js).
import { h } from '../dom.js';
import { inline } from '../md.js';
import { alsoCorrect, displayAnswer, expand, matchedAnswer } from '../../core/check/normalize.js';
import { gradeText, gradeFields } from '../../core/check/grade.js';
import { shuffle } from '../../core/content/build.js';
import { sentenceInput } from './tiles.js';

export const prompt = (text) => (text ? h('p', { class: 'prompt', html: inline(text) }) : null);

/** Order in which n choices are shown: shuffled, unless the item has shuffle: false. */
export function displayOrder(item, n) {
  const idx = Array.from({ length: n }, (_, i) => i);
  return item.shuffle === false ? idx : shuffle(idx);
}

/**
 * Question with several text boxes (gaps, table): check per box and fill in the correct answer.
 * Returns { check, reveal, lock, answer, restore, mark } for a renderer.
 */
export function fieldsItem(el, inputs, specs, ctx) {
  return {
    check() {
      const res = gradeFields(inputs.map((f) => f.value), specs, ctx);
      markFields(inputs, res.fields);
      return res;
    },
    reveal() {
      inputs.forEach((f, i) => {
        f.value = displayAnswer(specs[i].answers);
        f.classList.add('revealed');
      });
    },
    lock: () => lockInputs(el),
    answer: () => inputs.map((f) => f.value),
    restore: (values) => inputs.forEach((f, i) => { f.value = values?.[i] ?? ''; }),
    mark: (fields) => markFields(inputs, fields),
  };
}

/** Lock a sentence field and the rest of the question. */
export const sentenceLock = (f, el) => () => { f.field.lock(); lockInputs(el); };

export function markFields(inputs, fields) {
  inputs.forEach((inp, i) => {
    inp.classList.toggle('ok', fields?.[i] === true);
    inp.classList.toggle('bad', fields?.[i] === false);
    // A correct box stays as it is: you only correct what is red.
    if (fields?.[i] === true && fields.length > 1) inp.disabled = true;
  });
}

/**
 * Width of a field in characters. Not exactly the length of the answer: then the field would give away whether,
 * for example, -en still has to be added. Hence fixed sizes: 14, 22 or 30 characters, based on the longest correct
 * answer (all variants).
 */
export function fieldChars(spec) {
  const longest = Math.max(...[].concat(spec.answers ?? ['']).flatMap((a) => expand(String(a))).map((a) => a.length), 1);
  return longest <= 12 ? 14 : longest <= 20 ? 22 : 30;
}

export function textInput(spec, { size, label, wide } = {}) {
  return h('input', {
    type: 'text',
    class: `answer-input${wide ? ' wide' : ''}`,
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: false,
    lang: 'sv',
    'aria-label': label ?? 'Antwoord',
    size: size ?? fieldChars(spec),
  });
}

export function lockInputs(root) {
  root.querySelectorAll('input, select, button.chip, button.move, textarea').forEach((e) => (e.disabled = true));
}

/** Sentence field (typing or word tiles) with checking; shared by translating, transforming, listening etc. */
export function sentenceField(spec, ctx, { label, source, prefill, topic, placeholder, also = false } = {}) {
  const field = sentenceInput(spec, { label, source, prefill, placeholder, typed: ctx.typed, textInput, onComplete: () => ctx.ready?.() });
  let said = null;
  return {
    field,
    /** The learner's correct sentence (for "Beluister de zin"), or null. */
    said: () => said,
    check() {
      const res = gradeText(field.value(), spec, topic ? { ...ctx, topic } : ctx);
      field.mark(res.empty ? undefined : res.correct);
      said = res.correct ? matchedAnswer(spec.answers, field.value(), { caseSensitive: !!spec.caseSensitive }) : null;
      // Correct, and there are other correct sentences (another order or another word): show them.
      if (also && res.correct && !res.note) {
        const other = alsoCorrect(spec.answers, field.value(), { caseSensitive: !!spec.caseSensitive });
        if (other.length) return { ...res, note: `Ook goed: ${other.map((o) => `„${o}”`).join(' of ')}` };
      }
      return res;
    },
    reveal() {
      field.reveal(displayAnswer(spec.answers));
    },
  };
}
