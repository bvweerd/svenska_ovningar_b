// In Swedish a time adverbial can stand at the front (with inversion) or at the end:
//   "På kvällen tittar Bram på tv." = "Bram tittar på tv på kvällen."
// For a correct answer this module makes the other word order, so that the grader accepts that one too.
// Deliberately cautious: only for one simple main clause (no comma, conjunction or subordinate clause), only
// between position 1 (with inversion) and the end of that clause, with a recognisable subject, and never if
// that would put a sentence adverb such as "inte" before the verb (a typical mistake that the site rejects).
// Works on an answer with punctuation (commas count as a clause boundary) or on normalized text.
import { normalize } from './normalize.js';

/** Single words that can stand at the front or the end as a time adverbial. */
const TIME_WORDS = new Set([
  'idag', 'igår', 'imorgon', 'ikväll', 'inatt', 'imorse', 'iår', 'ifjol', 'iförrgår', 'iövermorgon',
  'ibland', 'nu', 'då', 'sedan', 'sen', 'snart', 'förut', 'senare', 'tidigt', 'sent',
]);

/** Words that can start a time adverbial (prepositions and the like). */
const TIME_START = new Set([
  'på', 'i', 'om', 'under', 'efter', 'före', 'vid', 'från', 'till', 'sedan', 'varje', 'klockan', 'nästa', 'förra', 'hela', 'en', 'ett', 'någon',
]);

/** Nouns for time (start of the word). */
const TIME_NOUN = /^((mån|tis|ons|tors|fre|lör|sön)dag|dag|morgon|morgn|förmiddag|eftermiddag|kväll|natt|nätt|helg(?!dag)|veck|månad|år|sommar|somr|vinter|vintr|vår|höst|jul|påsk|midsommar|nyår|timm|minut|sekund|lunch|middag|frukost|semester|stund|gång|januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december|\d)/;

/** Numbers after "klockan" ("klockan sex", "klockan halv sju"). */
const CLOCK_NUMBERS = new Set(['ett', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio', 'elva', 'tolv']);
/** Numerals inside a time adverbial ("i trettio år"). */
const NUMBER = /^(\d+|ett|två|tre|fyra|fem|sex|sju|åtta|nio|tio|elva|tolv|tretton|fjorton|femton|sexton|sjutton|arton|nitton|tjugo|trettio|fyrtio|femtio|sextio|sjuttio|åttio|nittio|hundra)$/;
const CLOCK_PARTS = new Set(['halv', 'kvart', 'över', 'nästan', 'ungefär', 'cirka']);

/** Sentence adverbs: not part of the subject. */
const SENTENCE_ADVERBS = new Set([
  'inte', 'aldrig', 'alltid', 'ofta', 'också', 'bara', 'redan', 'gärna', 'nog', 'väl', 'ju', 'sällan',
  'kanske', 'verkligen', 'ibland', 'fortfarande', 'heller', 'ens', 'just', 'nästan',
]);

/**
 * Conjunctions and other words that start a subordinate or second clause (also "trots att", "så att", "för att"
 * via att). In a compound sentence the time adverbial may belong to the subordinate clause, so then do nothing.
 */
const CONJUNCTIONS = new Set([
  'att', 'som', 'när', 'om', 'eftersom', 'därför', 'men', 'och', 'eller', 'för', 'så', 'innan', 'medan', 'fast', 'tills', 'utan', 'fastän', 'trots',
  'där', 'dit', 'varifrån', 'vars', 'vilken', 'vilket', 'vilka', 'hur', 'vad', 'vem', 'vems', 'varför', 'ifall', 'huruvida', 'sedan', 'än', 'samt',
]);

/** Question words that are not conjunctions, excluded as subject (var = where, but also "was": fine as a verb). */
const QUESTION_WORDS = new Set(['var', 'vart', 'varifrån']);

/** Personal pronouns that can only be a subject. */
const SUBJECT_PRONOUNS = new Set(['jag', 'du', 'han', 'hon', 'vi', 'ni', 'man']);

/** Verbs often followed by a subordinate clause without att ("Jag tror Olle kommer imorgon"). */
const SAY_THINK = new Set([
  'tror', 'trodde', 'tycker', 'tyckte', 'vet', 'visste', 'säger', 'sa', 'hoppas', 'hoppades', 'menar', 'antar', 'undrar', 'märker', 'hörde', 'hör', 'lovar', 'lovade',
]);

/** Prepositions: a subject never starts with one. */
const PREPOSITIONS = new Set([
  'på', 'i', 'om', 'under', 'efter', 'före', 'vid', 'från', 'till', 'av', 'med', 'hos', 'för', 'mot', 'över', 'genom',
  'bakom', 'framför', 'mellan', 'inom', 'utanför', 'runt', 'utan', 'sedan', 'klockan',
]);

/** Words that are only a subject with a noun after them ("min bror", not "min"). */
const NEEDS_NOUN = new Set([
  'en', 'ett', 'min', 'mitt', 'mina', 'din', 'ditt', 'dina', 'sin', 'sitt', 'sina', 'hans', 'hennes', 'dess', 'deras',
  'vår', 'vårt', 'våra', 'er', 'ert', 'era', 'denna', 'detta', 'dessa', 'varje', 'hela', 'samma',
]);

/** Words that start a subject of several words ("de flesta robotar", "två barn"). */
const DETERMINERS = new Set([
  ...NEEDS_NOUN, 'den', 'det', 'de', 'alla', 'många', 'några', 'någon', 'något', 'ingen', 'inget', 'inga', 'vissa', 'båda',
  'flera', 'andra', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio',
]);

const MAX_ADVERBIAL = 4;
const MAX_SUBJECT = 7; // two noun phrases of at most 3 words with "och"

/**
 * Words inside a time adverbial: time words, numbers, articles, prepositions and adjective forms
 * ("om tio år", "under de senaste åren", "klockan sex på måndag"), not a place as in "till skolan förra veckan".
 */
const timeInner = (w) => !CONJUNCTIONS.has(w) && !TIME_WORDS.has(w) && w !== 'inte' && w !== 'aldrig' && (
  TIME_NOUN.test(w) || NUMBER.test(w) || TIME_START.has(w) || DETERMINERS.has(w) || CLOCK_PARTS.has(w) || /[ae]$/.test(w));

/** Is this part a time adverbial? */
export function isTimeAdverbial(words) {
  if (!words.length || words.length > MAX_ADVERBIAL) return false;
  if (words.length === 1) return TIME_WORDS.has(words[0]);
  // The time word closes the time adverbial ("varje kväll", "om tio år"); otherwise it would swallow the verb
  // and the subject too ("varje kväll tittar Bram").
  const inner = words.slice(1, -1);
  const last = words.at(-1);
  const timeEnd = TIME_NOUN.test(last) || (words.includes('klockan') && CLOCK_NUMBERS.has(last));
  // "på middag" (invited for dinner) is not a time; "efter middagen" is.
  if (/^(lunch|middag|frukost)/.test(last) && !['efter', 'före', 'vid', 'under'].includes(words[0])) return false;
  // "till 1177" is a phone number, not a time.
  if (words[0] === 'till' && /^\d+$/.test(last)) return false;
  return TIME_START.has(words[0]) && timeEnd
    && inner.every(timeInner);
}

const plainWord = (w) => !SENTENCE_ADVERBS.has(w) && !CONJUNCTIONS.has(w);

/**
 * Head noun after a genitive ("Olles fru", "Brams nya jobb"). A genitive looks the same as a name ending in
 * -s ("Nils spelar fotboll"), so only with these words; they are never the verb.
 */
const GENITIVE_HEADS = new Set([
  'fru', 'man', 'mamma', 'pappa', 'son', 'söner', 'dotter', 'döttrar', 'syster', 'systrar', 'bror', 'bröder', 'barn', 'föräldrar',
  'mormor', 'morfar', 'farmor', 'farfar', 'moster', 'faster', 'morbror', 'farbror', 'kusin', 'kusiner', 'vän', 'vänner',
  'flickvän', 'pojkvän', 'sambo', 'familj', 'familjen', 'hund', 'katt', 'kollega', 'kollegor', 'chef', 'granne', 'grannar',
  'lärare', 'jobb', 'bil', 'hus', 'lägenhet',
]);

/** Genitive of a name or noun: "Olles", "Brams", "mammas" (not hans/hennes: those are in DETERMINERS). */
const genitive = (w) => w.length > 2 && w.endsWith('s') && !DETERMINERS.has(w) && !SUBJECT_PRONOUNS.has(w);

/**
 * One noun phrase as subject: one word (jag, Bram, det), or article/possessive/genitive + noun, optionally
 * with one adjective in between ("min gamla bil", "Olles fru", "den här boken"). This way "robotar vara" or
 * "min bror tidningen" is not a subject.
 */
function nounPhrase(words) {
  if (!words.length || words.length > 3 || !words.every(plainWord)) return false;
  if (words.some((w) => TIME_WORDS.has(w) || PREPOSITIONS.has(w) || QUESTION_WORDS.has(w))) return false;
  const [first, second, third] = words;
  const pronoun = ['den', 'det', 'de'].includes(first);
  const standalone = pronoun || first === 'alla' || first === 'ingen';
  // One word: no article or numeral ("många tittar svenskar …"), but den/det/de, alla and ingen are fine.
  if (words.length === 1) return (standalone || !DETERMINERS.has(first)) && !CLOCK_NUMBERS.has(first) && !CLOCK_PARTS.has(first);
  if (words.slice(1).some((w) => DETERMINERS.has(w) || (SUBJECT_PRONOUNS.has(w) && w !== 'man'))) return false;
  const adjective = /[ae]$/.test(second);
  // Genitive: "Olles fru", "Brams nya jobb" (not "Nils fotboll").
  if (genitive(first)) return GENITIVE_HEADS.has(words.at(-1)) && (words.length === 2 || adjective);
  if (!DETERMINERS.has(first)) return false;
  // den/det/de + noun only as "de flesta …", "den här …" or with an adjective + definite form
  // ("de gamla möblerna"); not "de middag" or "det ska bli".
  if (pronoun) {
    return words.length === 3 && (['flesta', 'här', 'där'].includes(second) || (adjective && /(en|et|na)$/.test(third)));
  }
  return words.length === 2 || adjective;
}

/**
 * Is this a recognisable subject? One noun phrase, or two joined by "och":
 * "Fleur och Bram", "Erik och jag", "Bram och hans fru", "min syster och hennes man".
 * A single word next to "och" must be a pronoun or a name (capital letter), so that
 * "Jag duschar och äter frukost" does not give a subject "jag och äter". names: words with a capital letter.
 */
function plainSubject(words, names = new Set()) {
  const i = words.indexOf('och');
  if (i === -1) return nounPhrase(words);
  const conjunct = (part) => nounPhrase(part) && (part.length > 1 || SUBJECT_PRONOUNS.has(part[0]) || part[0] === 'de' || names.has(part[0]));
  return i > 0 && !words.includes('och', i + 1) && conjunct(words.slice(0, i)) && conjunct(words.slice(i + 1));
}

/** Can this be the finite verb in position 2? (We do not know the verbs; rule out what is impossible.) */
const plainVerb = (w) => plainWord(w) && !DETERMINERS.has(w) && !TIME_WORDS.has(w) && !TIME_START.has(w)
  && !CLOCK_NUMBERS.has(w) && !CLOCK_PARTS.has(w) && !PREPOSITIONS.has(w) && !GENITIVE_HEADS.has(w) && w !== 'här' && w !== 'där';

/**
 * No subordinate clause in the rest. "kommer att + infinitive" is fine: there att is not a conjunction.
 * The rest does not end in a preposition or article: then the time adverbial belonged to a larger phrase
 * ("bott här i nästan ett år", "feber sen igår", "strax efter klockan sex").
 */
function simpleRest(words, verb, adverbial) {
  // "(från) måndag till torsdag" belongs together.
  if (adverbial[0] === 'till' && (words.includes('från') || TIME_NOUN.test(words.at(-1) ?? ''))) return false;
  const last = words.at(-1);
  if (last && (PREPOSITIONS.has(last) || (NEEDS_NOUN.has(last) && last !== 'ett') || CLOCK_PARTS.has(last) || ['sen', 'strax', 'redan'].includes(last))) return false;
  // A subject form in the rest is a second clause without att: "Jag tror [att] Olle kommer imorgon".
  // ("man" in "hennes man" is not a pronoun.)
  const pronounAt = (w, i) => SUBJECT_PRONOUNS.has(w) && !(w === 'man' && i > 0 && (DETERMINERS.has(words[i - 1]) || genitive(words[i - 1])));
  if (words.some(pronounAt) || [verb, ...words].some((w) => SAY_THINK.has(w))) return false;
  // "dit"/"där" as the last word is a place adverbial ("Vi åker dit imorgon"), not a subordinate clause.
  const adverbAt = (w, i) => (w === 'dit' || w === 'där') && i === words.length - 1;
  return words.every((w, i) => !CONJUNCTIONS.has(w) || adverbAt(w, i) || (i === 0 && w === 'att' && verb === 'kommer'));
}

/**
 * Comma, semicolon or colon inside the sentence: more than one clause, or a subordinate clause. A question
 * ("Jobbar Fleur hemma idag?", "Var bor ni nu?") has no subject at the front: do nothing there either.
 */
const hasClauseBreak = (text) => /[,;:]/.test(text.replace(/[\s.!?;:,]+$/u, '')) || text.includes('?');

// Adverbs of manner or place that usually come before the time ("lagar middag tillsammans på kvällen").
// If the learner puts the time before them ("på kvällen tillsammans"), that is less common: not a mistake, but
// a tip with the usual order (mid: true; see gradeText). Not for "också": there the meaning changes.
const FINAL = new Set(['tillsammans', 'hemma', 'ute', 'inne', 'själv', 'själva', 'ensam', 'igen']);
const beforeFinal = (R, A) => (R.length >= 2 && FINAL.has(R.at(-1)) ? [...R.slice(0, -1), ...A, R.at(-1)] : null);

/**
 * Other correct word orders of one answer, with the direction:
 *   front → end:  A V S R  →  S V R A   (fronted: false)
 *   end → front:  S V R A  →  A V S R   (fronted: true)
 * The answer may contain punctuation (a comma inside the sentence = no move). opts: see normalize.
 */
export function movedAdverbialOrders(answer, opts) {
  if (hasClauseBreak(String(answer ?? ''))) return [];
  const n = normalize(answer, opts);
  const w = n.split(' ').filter(Boolean);
  // Words with a capital letter in the answer (names; the first word of the sentence counts too).
  const names = new Set(String(answer).split(/\s+/).filter((t) => /^\p{Lu}/u.test(t)).map((t) => normalize(t)));
  const out = new Map();
  if (w.length < 3) return [];
  const add = (words, fronted, mid = null) => {
    const text = words.join(' ');
    if (text !== n && !out.has(text)) out.set(text, { text, fronted, ...(mid && { mid: true, ...mid }) });
  };
  for (let a = 1; a <= MAX_ADVERBIAL; a++) {
    for (let s = 1; s <= MAX_SUBJECT; s++) {
      // Front → end
      if (a + 1 + s <= w.length) {
        const A = w.slice(0, a);
        const V = w[a];
        const S = w.slice(a + 1, a + 1 + s);
        const R = w.slice(a + 1 + s);
        // "Idag kommer Olles fru": the subject is not just "Olles".
        const cutGenitive = genitive(S.at(-1)) && GENITIVE_HEADS.has(R[0]);
        if (isTimeAdverbial(A) && plainVerb(V) && plainSubject(S, names) && !cutGenitive && simpleRest(R, V, A)) {
          add([...S, V, ...R, ...A], false);
          const mid = beforeFinal(R, A);
          if (mid) add([...S, V, ...mid], false, { final: R.at(-1), time: A.join(' ') });
        }
      }
      // End → front
      if (s + 1 + a <= w.length) {
        const S = w.slice(0, s);
        const V = w[s];
        const R = w.slice(s + 1, w.length - a);
        const A = w.slice(w.length - a);
        if (isTimeAdverbial(A) && plainVerb(V) && plainSubject(S, names) && simpleRest(R, V, A)) {
          add([...A, V, ...S, ...R], true);
          const mid = beforeFinal(R, A);
          if (mid) add([...S, V, ...mid], false, { final: R.at(-1), time: A.join(' ') });
        }
      }
    }
  }
  return [...out.values()];
}

/** Only the other word orders (normalized text). */
export function movedAdverbials(answer, opts) {
  return movedAdverbialOrders(answer, opts).map((m) => m.text);
}
