// Pure grading functions per item type. They always return { correct, tip?, kind? }.
import { normalize, variants, expand } from './normalize.js';
import { movedAdverbialOrders } from './adverbial.js';
import { diagnose, diacriticSlip, fold } from './diagnose.js';
import { clockAnswers, clockFeedback } from './clock.js';

const asList = (x) => (x === undefined ? [] : [].concat(x));

// "Fleur och Bram" = "Bram och Fleur": two names (or a name and jag/du/…) joined by och may also be swapped.
const PAIR = /(?<![\p{L}\p{N}])(\p{Lu}[\p{L}-]*) och (\p{Lu}[\p{L}-]*|jag|du|han|hon|vi|ni|de)(?![\p{L}\p{N}])/gu;
const SUBJ = new Set(['jag', 'du', 'han', 'hon', 'vi', 'ni', 'de']);
function swapPairs(text) {
  return text.replace(PAIR, (m, a, b, at) => {
    // A pronoun at the start of the sentence (Jag och Bram) becomes lower case after the swap (Bram och jag).
    const first = at === 0 && SUBJ.has(a.toLowerCase()) ? a.toLowerCase() : a;
    const second = at === 0 && SUBJ.has(b) ? b.charAt(0).toUpperCase() + b.slice(1) : b;
    return `${second} och ${first}`;
  });
}
/** All expanded correct answers, plus the same sentences with the names around och swapped. */
function answerTexts(answers) {
  const list = asList(answers).flatMap((a) => expand(a));
  return [...new Set([...list, ...list.map(swapPairs)])];
}

// Compute once per answer list: an item can have hundreds of variants, and they are checked again on every
// attempt (and in the tests for every variant).
const cache = new WeakMap();
function prepared(answers, opts) {
  const key = Array.isArray(answers) ? answers : null;
  const hit = key && cache.get(key)?.[opts.caseSensitive ? 'cs' : 'ci'];
  if (hit) return hit;
  const texts = answerTexts(answers);
  const out = { texts, expected: variants(texts, opts), expectedSet: null, moved: null };
  out.expectedSet = new Set(out.expected);
  if (key) cache.set(key, { ...cache.get(key), [opts.caseSensitive ? 'cs' : 'ci']: out });
  return out;
}
const movedFor = (prep, opts) => (prep.moved ??= prep.texts
  .flatMap((e) => movedAdverbialOrders(e, opts).map((m) => ({ ...m, source: e }))));

/**
 * Open text answer. spec: { answers, feedback?, caseSensitive?, fixedOrder? }
 * ctx.fixedOrder (or spec.fixedOrder): the task prescribes the word order (e.g. "start with the time
 * adverbial"). Another correct order is then not a mistake, but not correct yet either: { retry, tip }.
 */
export function gradeText(input, spec, ctx = {}) {
  const opts = { caseSensitive: !!spec.caseSensitive };
  const n = normalize(input, opts);
  if (!n) return { correct: false, empty: true, tip: 'Je hebt nog niets ingevuld.' };
  const prep = prepared(spec.answers, opts);
  const expected = prep.expected;
  if (prep.expectedSet.has(n)) return { correct: true };

  // Real mistakes go first: a retry rule (correct Swedish, different form) only applies if no other rule matches.
  const rules = [...(spec.feedback ?? [])].sort((x, y) => Number(!!x.retry) - Number(!!y.retry));
  for (const f of rules) {
    const hitMatch = asList(f.match).some((m) => variants([m], opts).includes(n));
    const hitContains = asList(f.contains).some((c) => ` ${n} `.includes(` ${normalize(c, opts)} `));
    // retry: correct Swedish, but not what the task practises. Not a mistake, but another attempt (like fixedOrder).
    if (hitMatch || hitContains) return f.retry ? { correct: false, retry: true, kind: 'feedback', tip: f.tip } : { correct: false, kind: 'feedback', tip: f.tip };
  }
  // Time adverbial at the front or the end: also correct (the listed mistakes above go first).
  // Made from the patterns with punctuation, so that a comma (subordinate clause) prevents a move.
  const moved = spec.options ? undefined : movedFor(prep, opts).find((m) => m.text === n);
  if (moved) {
    if (spec.fixedOrder || ctx.fixedOrder) {
      // fronted: the learner put the time adverbial first, while the task starts with something else.
      const tip = moved.fronted
        ? 'Dat is goed Zweeds, maar volg de opdracht: begin de zin zoals gevraagd.'
        : 'Dat is goed Zweeds, maar de opdracht is anders: begin de zin met de tijdsbepaling, net als in het Nederlands. Let dan op de inversie.';
      return { correct: false, retry: true, kind: 'order', tip };
    }
    if (moved.mid) {
      return { correct: false, retry: true, kind: 'order', tip: `Dat kan, maar gewoner is de tijd helemaal achteraan: eerst *${moved.final}*, dan *${moved.time}* (… ${moved.final} ${moved.time}).` };
    }
    return { correct: true, moved: true, note: `Het voorbeeldantwoord zet de tijdsbepaling op een andere plek: „${moved.source.replace(/\s+/g, ' ').trim()}”` };
  }
  // For a dropdown list a fixed tip is more useful than a spelling diagnosis.
  if (spec.options && spec.tip) return { correct: false, kind: 'feedback', tip: spec.tip };
  // An error rule for the whole answer that only misses on å/ä/ö: name both points (issue #112). Not if the answer
  // is correct apart from å/ä/ö: then the diagnosis below says exactly that.
  if (!expected.some((e) => fold(e) === fold(n))) {
    for (const f of rules) {
      const slip = variants(asList(f.match), opts).map((m) => diacriticSlip(n, m)).find(Boolean);
      if (slip) return { correct: false, kind: 'feedback', tip: `${f.tip} ${slip}` };
    }
  }
  const d = diagnose(n, expected, ctx);
  return { correct: false, kind: d?.kind ?? 'unknown', tip: d?.tip ?? spec.tip };
}

export function gradeMc(index, item) {
  if (index === null || index === undefined) return { correct: false, empty: true, tip: 'Kies eerst een antwoord.' };
  if (index === item.answer) return { correct: true };
  return { correct: false, kind: 'mc', tip: item.optionTips?.[index] ?? item.tip };
}

export function gradeMulti(indices, item) {
  const chosen = new Set(indices);
  if (!chosen.size) return { correct: false, empty: true, tip: 'Kies minstens één antwoord.' };
  const good = new Set(item.answers);
  const wrong = [...chosen].filter((i) => !good.has(i)).length;
  const missing = [...good].filter((i) => !chosen.has(i)).length;
  if (!wrong && !missing) return { correct: true };
  const parts = [];
  if (wrong) parts.push(`${wrong} van je keuzes ${wrong === 1 ? 'is' : 'zijn'} niet goed`);
  if (missing) parts.push(`je mist er nog ${missing}`);
  const tip = parts.join(' en ') + '.';
  return { correct: false, kind: 'multi', tip: tip[0].toUpperCase() + tip.slice(1) + (item.tip ? ` ${item.tip}` : '') };
}

export function gradeTrueFalse(value, item) {
  if (value === null || value === undefined) return { correct: false, empty: true, tip: 'Kies Rätt of Fel.' };
  if (value === item.answer) return { correct: true };
  return { correct: false, kind: 'truefalse', tip: item.tip ?? 'Lees de tekst nog eens goed.' };
}

/** Sentence building: join the chosen tiles (including a fixed first word) into a sentence. */
export function gradeOrder(chosenTokens, item, ctx) {
  if (chosenTokens.length < item.tokens.length) {
    return { correct: false, empty: true, tip: 'Gebruik alle woorden.' };
  }
  const sentence = [item.start, ...chosenTokens].filter(Boolean).join(' ');
  return gradeText(sentence, item, ctx);
}

/** Dialogue: order of line indexes. The lines are in the correct order in the content. */
export function gradeDialogue(order, item) {
  const firstWrong = order.findIndex((v, i) => v !== i);
  if (firstWrong === -1) return { correct: true };
  return {
    correct: false,
    kind: 'dialogue',
    tip: `${order.filter((v, i) => v !== i).length} regels staan nog niet op de goede plek (rood); de groene staan goed. Kijk eerst naar regel ${firstWrong + 1}: welke zin is een logische reactie op de zin ervoor?`,
  };
}

/** Matching: answer[i] is the chosen right index for left index i. */
export function gradeMatch(answer, item) {
  if (answer.some((v) => v === null || v === undefined || v === '')) {
    return { correct: false, empty: true, tip: 'Koppel eerst alle woorden.' };
  }
  const wrong = answer.map((v, i) => (v === i ? null : i)).filter((i) => i !== null);
  if (!wrong.length) return { correct: true, fields: answer.map(() => true) };
  return {
    correct: false,
    kind: 'match',
    fields: answer.map((v, i) => v === i),
    share: shareOf(answer.map((v, i) => v === i)),
    tip: `${wrong.length} ${wrong.length === 1 ? 'koppeling klopt' : 'koppelingen kloppen'} nog niet (rood gemarkeerd).`,
  };
}

/** Share of the fields that is correct (if there is more than one), for partial points in the score. */
const shareOf = (fields) => (fields.length > 1 ? fields.filter(Boolean).length / fields.length : undefined);

/** Several text fields (gap items with several gaps, tables). */
export function gradeFields(inputs, specs, ctx) {
  const results = specs.map((spec, i) => gradeText(inputs[i], spec, { ...ctx, topic: spec.topic ?? ctx.topic }));
  if (results.every((r) => r.correct)) return { correct: true, fields: results.map(() => true) };
  if (results.every((r) => r.empty)) return { correct: false, empty: true, tip: 'Je hebt nog niets ingevuld.' };
  const firstWrong = results.find((r) => !r.correct && !r.empty && r.tip) ?? results.find((r) => !r.correct);
  const goodCount = results.filter((r) => r.correct).length;
  // With several fields: how many are already correct. Those turn green and stay (see ui/items/fields.js).
  const prefix = specs.length > 1
    ? `${goodCount} van ${specs.length} goed.${goodCount ? ' De groene staan vast; verbeter de rode.' : ''} `
    : '';
  return {
    correct: false,
    kind: firstWrong.kind,
    fields: results.map((r) => r.correct),
    share: shareOf(results.map((r) => r.correct)),
    tip: (prefix + (firstWrong.tip ?? '')).trim() || undefined,
  };
}

export function clockSpec(item) {
  return {
    answers: clockAnswers(item.time),
    feedback: [...(item.feedback ?? []), ...clockFeedback(item.time)],
    tileStart: 'Klockan är', // with word tiles this is fixed at the front (ui/items/tiles.js)
  };
}

/** "Hulp" for a free writing task: what the text can contain, without grading it. */
export function freeHelp(item) {
  return [
    ...(item.minWords ? [`Ongeveer ${item.minWords} woorden`] : []),
    ...(item.require ?? []).map((req) => req.label ?? `Gebruik „${[].concat(req.any ?? req.word)[0]}”`),
  ];
}

/** Count words and see which help words are in the text (internal only; the learner sees no ticks). */
export function checkFree(text, item) {
  const n = normalize(text);
  const words = n ? n.split(' ').length : 0;
  const checks = [];
  if (item.minWords) {
    checks.push({ ok: words >= item.minWords, label: `Minstens ${item.minWords} woorden (nu ${words})` });
  }
  for (const req of item.require ?? []) {
    const opts = [].concat(req.any ?? req.word);
    const ok = opts.some((w) => ` ${n} `.includes(` ${normalize(w)} `));
    checks.push({ ok, label: req.label ?? `Gebruikt „${opts[0]}”` });
  }
  return { checks, allOk: checks.every((c) => c.ok), words };
}

/** Sorting: choice[i] is the chosen category for item i. */
export function gradeSort(choice, item) {
  if (choice.some((c) => c === null || c === undefined)) return { correct: false, empty: true, tip: 'Kies bij elke regel een categorie.' };
  const fields = choice.map((c, i) => c === item.items[i].cat);
  const wrong = fields.map((ok, i) => (ok ? null : i)).filter((i) => i !== null);
  if (!wrong.length) return { correct: true, fields };
  const first = item.items[wrong[0]];
  const tip = first.tip ? `„${first.text.replace(/\*/g, '')}”: ${first.tip}` : item.tip;
  return {
    correct: false,
    kind: 'sort',
    fields,
    share: shareOf(fields),
    tip: `${wrong.length === 1 ? 'Eén regel staat' : `${wrong.length} regels staan`} nog in de verkeerde categorie.${tip ? ` ${tip}` : ''}`,
  };
}
