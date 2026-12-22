// Registry of item types: everything the app knows about a type apart from the screen. A new type gets
// a definition here (and a renderer in ui/items/index.js); validation, answer hash, reading aloud,
// the difficulty report and the item card read the registry instead of having their own switch.
//
// A definition: {
//   type, name             name in Dutch (in the overview of a chapter)
//   validate(item, err, recurse)   error messages via err(text); recurse(subItem, label) for steps
//   answerPart(item, recurse)      what determines what is correct (answer hash); default [type, answers]
//   spoken(item, recurse)          the correct Swedish sentence to read aloud, or null
//   selfChecking(item, recurse)    grades itself as soon as you choose (no Controleer button needed)
//   produce                        counts as producing language yourself (difficulty report)
//   answerSentence                 length of the first correct answer counts as an answer sentence
//   gradable                       false: the app does not grade it (free writing)
//   dictation                      the correct sentence (spokenText) is suitable for the dictation
//   hint(item)                     text behind the Hint button (an own `help` in the item goes first)
// }
// The grading itself is in core/check/grade.js; the renderers call it.
import * as choice from './choice.js';
import * as text from './text.js';
import * as other from './other.js';

const steps = {
  type: 'steps',
  name: 'in stappen',
  selfChecking: (item, recurse) => recurse(item.steps?.[0] ?? {}),
  validate(item, err, recurse) {
    if (!item.steps?.length || item.steps.length < 2) err('steps heeft minstens 2 stappen nodig');
    item.steps?.forEach((s, i) => recurse(s, `stap ${i + 1}`));
  },
  answerPart: (item, recurse) => ['steps', (item.steps ?? []).map(recurse)],
  spoken: (item, recurse) => [...item.steps].reverse().map(recurse).find(Boolean) ?? null,
};

export const ITEM_TYPES = Object.freeze(Object.fromEntries(
  [...Object.values(choice), ...Object.values(text), ...Object.values(other), steps].filter((t) => t?.type).map((t) => [t.type, t]),
));

export const itemType = (type) => ITEM_TYPES[type] ?? null;

/** The part of an item that determines what is correct (for the answer hash). */
export function answerPart(item) {
  if (!item || typeof item !== 'object') return item ?? null;
  const t = itemType(item.type);
  return t?.answerPart ? t.answerPart(item, answerPart) : [item.type, item.answers ?? null];
}

/** The correct Swedish sentence for an item, or null if there is nothing sensible to read aloud. */
export function spokenText(item) {
  if (!item) return null;
  if (item.say) return item.say;
  return itemType(item.type)?.spoken?.(item, spokenText) ?? null;
}

/** Does the item grade itself as soon as you choose? (Enter keeps working.) */
export function selfChecking(item) {
  return !!itemType(item?.type)?.selfChecking?.(item, selfChecking);
}

/**
 * Hint behind the "Hint" button: an own `help` in the item, otherwise what the type can give
 * (the start of the answer), or null.
 */
export function hintFor(item) {
  if (!item) return null;
  if (item.help) return item.help;
  return itemType(item.type)?.hint?.(item, hintFor) ?? null;
}

/** Does the app grade this item? (Not for free writing.) */
export const isGradable = (item) => itemType(item?.type)?.gradable !== false;

/** How many steps of a long task (steps) are kept in the review (issue #97). */
export const REVIEW_STEPS = 3;

/**
 * A long task outside its own exercise (review, mistakes, mix): a few random steps in their order, without
 * free writing and without the closing sentence about the whole task. Different steps each time, so that you
 * do not learn the task by heart and the review stays short (issue #97). Other items: unchanged.
 */
export function reviewVersion(item, rand = Math.random, n = REVIEW_STEPS) {
  if (item?.type !== 'steps') return item;
  const idx = item.steps.map((s, i) => (isGradable(s) ? i : -1)).filter((i) => i >= 0);
  if (idx.length <= n) return item;
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  const keep = idx.slice(0, n).sort((a, b) => a - b);
  const { explain, ...rest } = item;
  return { ...rest, steps: keep.map((i) => item.steps[i]) };
}

/** Suitable for the dictation: you can write down the correct sentence of this type from hearing it. */
export const forDictation = (item) => !!itemType(item?.type)?.dictation;

/** Counts as producing language yourself in the difficulty report. */
export const isProduce = (item) => !!itemType(item?.type)?.produce;

/** Does the length of the first correct answer count as an answer sentence? */
export const hasAnswerSentence = (item) => !!itemType(item?.type)?.answerSentence;

/** Dutch name of a type. */
export const typeName = (type) => itemType(type)?.name ?? type;
