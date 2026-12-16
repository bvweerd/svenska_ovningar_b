// Zet ruwe hoofdstukinhoud (YAML) om naar het model dat de site gebruikt,
// inclusief automatisch gegenereerde woordenschatoefeningen.
import { normalize, variants } from '../check/normalize.js';
import { firstLetters } from '../items/text.js';
import { hintFor, selfChecking, isGradable } from '../items/index.js';

/** Eenvoudige, voorspelbare pseudo-random generator (zodat builds en tests stabiel zijn). */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const article = (sv) => (sv.match(/^(en|ett) /) ?? [])[1];
// Soort woord, zodat de foute keuzes op het goede antwoord lijken (zelfstandig naamwoord met lidwoord, werkwoord …).
const kind = (v) => (article(v.sv) ? 'noun' : v.sv.startsWith('att ') ? 'verb' : 'other');
// Nederlandse vertaling zonder lidwoorden: "een buurman, een buurvrouw" → "buurman, buurvrouw".
const nlBare = (nl) => nl.replace(/(^|, )(een|de|het) /g, '$1');
const bare = (sv) => sv.replace(/^(en|ett|att) /, '');

/** Lange woordenlijsten worden per ronde van zoveel woorden geoefend (zie pickRound in core/progress/record.js). */
export const VOCAB_ROUND = 10;

export const list = (x) => [].concat(x ?? []);

const words = (t) => normalize(t).split(/\s+/);
const lettersHelp = (answer) => `Het woord ${firstLetters([answer])}.`;

// Terugval als de site geen meervoudkaart met `hint` heeft (anders geldt die, zie vocabExercises).
const PLURAL_HELP = 'Vuistregels: en-woord op -a → **-or**, veel en-woorden → **-ar**, klemtoon op de laatste lettergreep (ook ett-woorden) of een leenwoord → **-er**, '
  + 'ett-woord op een onbeklemtoonde klinker → **-n**, ett-woord op een medeklinker → **geen uitgang**. Sommige woorden veranderen van klinker.';

/** Eerste betekenis zonder lidwoord en toelichting: "een klok, een horloge" → "klok". */
// Een toelichting vast aan een woord valt weg zonder de woorden aan elkaar te plakken: "een (telefoon)gesprek" → "gesprek".
const firstSense = (nl) => nlBare(nl.replace(/\([^)]*\)(?=\S)/g, '').replace(/\s*\([^)]*\)/g, '').split(',')[0].trim());
const BOLD = /\*\*([^*]+)\*\*/g;

/**
 * Woord in een voorbeeldzin: ex = "Jag tar **bussen** varje morgon." (precies één vet stuk).
 * Geeft { text, answer } met ___ op de plek van het vette stuk, of null.
 */
export function exampleGap(ex) {
  const hits = [...String(ex ?? '').matchAll(BOLD)];
  if (hits.length !== 1) return null;
  return { text: ex.replace(BOLD, '___'), answer: hits[0][1] };
}

/**
 * Woord-entry in content: { sv, nl, def?, pl?, plDef?, mass?, alt?, ex?, exNl?, note? }
 *   def  bepaalde vorm enkelvoud (bilen; of een lijst als beide goed zijn), pl  meervoud (bilar; of een lijst als beide goed zijn),
 *   plDef  bepaalde vorm meervoud (bilarna; alleen voor de tip bij die veelgemaakte fout),
 *   mass  true als het woord meestal zonder lidwoord wordt gebruikt (ha feber, fira jul);
 *         dan is het woord zonder en/ett ook goed, met een uitleg over het geslacht,
 *   ex   Zweedse voorbeeldzin met het woord **vet**, exNl  de Nederlandse vertaling daarvan,
 *   note  extra uitleg na de vertaalvraag (bijvoorbeeld een betekenis die je niet moet verwarren).
 * @param nounTopic    onderwerp voor de en/ett-oefening: "substantiv" als de cursus daar een
 *                     uitlegkaart voor heeft (A1–A2), anders "woordenschat". Zo ook pluralTopic.
 */
export function vocabExercises(vocab, chapterNo, { nounTopic = 'woordenschat', pluralTopic = 'woordenschat', pluralFrom = 0, cardHints = new Map() } = {}) {
  if (!vocab?.length) return [];
  const rand = rng(chapterNo * 7919 + vocab.length);
  const exercises = [];

  exercises.push({
    id: 'woorden-sv-nl',
    title: 'Wat betekent het?',
    instruction: 'Kies de juiste Nederlandse vertaling.',
    topic: 'woordenschat',
    generated: true,
    // Alleen herkennen: in de herhaling komt een vorm waarin je het woord zelf maakt (srs.dueItems).
    receptive: true,
    shuffle: true,
    roundSize: VOCAB_ROUND,
    items: vocab.map((v) => {
      const pool = shuffle(vocab.filter((o) => o.nl !== v.nl), rand);
      const same = pool.filter((o) => kind(o) === kind(v));
      const others = [...same, ...pool.filter((o) => kind(o) !== kind(v))].slice(0, 3).map((o) => o.nl);
      // Meestal zonder lidwoord (ha tur, fira jul): dan ook zo tonen; „en tur” is iets anders (een ritje).
      const shown = v.mass && article(v.sv) ? bare(v.sv) : v.sv;
      return { id: v.sv, type: 'mc', prompt: shown, say: shown, options: [v.nl, ...others], answer: 0 };
    }),
  });

  exercises.push({
    id: 'woorden-nl-sv',
    title: 'Hoe zeg je het in het Zweeds?',
    instruction: 'Vertaal naar het Zweeds. Schrijf bij zelfstandige naamwoorden het lidwoord (en/ett) erbij, bij werkwoorden „att”.',
    topic: 'woordenschat',
    generated: true,
    shuffle: true,
    roundSize: VOCAB_ROUND,
    items: vocab.map((v) => {
      const feedback = [];
      const art = article(v.sv);
      if (art && !v.mass) {
        feedback.push({ match: bare(v.sv), tip: `Vergeet het lidwoord niet: is „${bare(v.sv)}” een en-woord of een ett-woord?` });
        feedback.push({
          match: `${art === 'en' ? 'ett' : 'en'} ${bare(v.sv)}`,
          tip: `Bijna: „${bare(v.sv)}” is een ${art}-woord.`,
        });
      }
      const defs = list(v.def).filter((d) => d !== bare(v.sv));
      // Nederlands met de/het („het weer”): dan is de bepaalde vorm (vädret) ook een goede vertaling.
      const nlDefinite = /^(de|het) /.test(v.nl);
      if (art && defs.length && !nlDefinite) {
        feedback.push({ match: defs, tip: `Dat is de bepaalde vorm. Gevraagd wordt de onbepaalde vorm: ${v.mass ? `„${bare(v.sv)}”` : `„${v.sv}”`}.` });
      }
      if (v.sv.startsWith('att ')) {
        feedback.push({ match: bare(v.sv), tip: 'Zet „att” voor de infinitief, net als „te” in het Nederlands.' });
      }
      const answers = [v.sv, ...(art && v.mass ? [bare(v.sv)] : []), ...(art && nlDefinite ? defs : []), ...(v.alt ?? [])];
      const notes = [];
      if (art && v.mass) notes.push(`„${bare(v.sv)}” gebruik je meestal zonder en/ett.`);
      if (art && (v.mass || nlDefinite)) notes.push(`Het is een ${art}-woord: ${[v.sv, ...list(v.def)].join(', ')}.`);
      if (v.note) notes.push(v.note);
      if (notes.length) return { id: v.sv, type: 'translate', prompt: v.nl, answers, feedback, explain: notes.join(' ') };
      return { id: v.sv, type: 'translate', prompt: v.nl, answers, feedback };
    }),
  });

  const nouns = vocab.filter((v) => article(v.sv) && v.def);
  if (nouns.length) {
    exercises.push({
      id: 'woorden-en-ett',
      title: 'En of ett? En de bepaalde vorm',
      instruction: 'Kies het lidwoord en schrijf daarna de bepaalde vorm.',
      topic: nounTopic,
      generated: true,
      shuffle: true,
      roundSize: VOCAB_ROUND,
      items: nouns.map((v) => ({
        id: v.sv,
        type: 'steps',
        steps: [
          {
            type: 'mc',
            prompt: `„${bare(v.sv)}” (${nlBare(v.nl)}) is een …`,
            options: ['en-woord', 'ett-woord'],
            answer: article(v.sv) === 'en' ? 0 : 1,
            shuffle: false,
            tip: 'Het geslacht moet je per woord leren. Ongeveer drie op de vier woorden zijn en-woorden.',
          },
          {
            type: 'gap',
            text: `${v.sv} → ___`,
            gaps: [{ answers: list(v.def) }],
          },
        ],
      })),
    });
  }

  // Het meervoud pas oefenen vanaf het hoofdstuk waarin het wordt uitgelegd (pluralFrom).
  const plurals = chapterNo >= pluralFrom ? vocab.filter((v) => article(v.sv) && v.pl) : [];
  if (plurals.length) {
    exercises.push({
      id: 'woorden-meervoud',
      title: 'Meervoud van de woorden',
      instruction: 'Schrijf het meervoud (onbepaald, zonder lidwoord).',
      topic: pluralTopic,
      generated: true,
      shuffle: true,
      roundSize: VOCAB_ROUND,
      // Regelhint: de vuistregels, niet de beginletters (die herhaalden het enkelvoud).
      help: cardHints.get('plural') ?? PLURAL_HELP,
      items: plurals.map((v) => {
        const pl = list(v.pl);
        const feedback = [];
        if (!pl.includes(bare(v.sv))) feedback.push({ match: [bare(v.sv), v.sv], tip: 'Dat is nog enkelvoud. Hoe luidt het meervoud? Let op: sommige woorden krijgen geen uitgang of veranderen van klinker.' });
        const defSg = list(v.def).filter((d) => !pl.includes(d));
        if (defSg.length) feedback.push({ match: defSg, tip: 'Dat is de bepaalde vorm enkelvoud. Gevraagd wordt het meervoud.' });
        const plDef = list(v.plDef).filter((d) => !pl.includes(d));
        if (plDef.length) feedback.push({ match: plDef, tip: 'Dat is de bepaalde vorm meervoud („de …”). Gevraagd wordt het onbepaalde meervoud.' });
        return {
          id: v.sv,
          type: 'gap',
          text: `${v.sv} (${firstSense(v.nl)}) → meervoud: ___`,
          gaps: [{ answers: pl, feedback }],
        };
      }),
    });
  }

  const examples = vocab.map((v) => ({ v, gap: exampleGap(v.ex) })).filter(({ gap }) => gap);
  if (examples.length) {
    exercises.push({
      id: 'woorden-in-zin',
      title: 'Woorden in een zin',
      instruction: 'Vul het Zweedse woord in, in de goede vorm. De Nederlandse zin staat erboven. Weet je het woord niet, tik dan op Hint.',
      topic: 'woordenschat',
      generated: true,
      shuffle: true,
      roundSize: VOCAB_ROUND,
      // Geen zichtbare hint met het grondwoord: die verklapte vaak het antwoord (förmiddag →
      // förmiddagen). Wie het woord niet weet, vraagt het met de knop Hint (telt dan niet als in één
      // keer goed). Het grondwoord typen waar een andere vorm hoort, geeft een gerichte tip.
      items: examples.map(({ v, gap }) => {
        const base = bare(v.sv);
        // Is het grondwoord zelf al goed (een woord dat niet verbuigt)? Dan geen tip over de vorm.
        const same = variants([gap.answer]).includes(normalize(base)) || /[()[\]{}|]/.test(base);
        const feedback = same ? [] : [{ match: base, tip: `Goed woord! Maar in deze zin hoort een andere vorm van „${base}”.` }];
        return {
          id: v.sv,
          type: 'gap',
          prompt: v.exNl,
          text: gap.text,
          // Verbuigt het woord, dan is het grondwoord een hint (de vorm blijft het werk); zo niet, dan
          // zou het grondwoord het hele antwoord zijn: dan alleen de beginletters.
          help: same || variants([gap.answer]).some((a) => words(base).includes(a)) ? lettersHelp(gap.answer) : `Het woord is „${base}” (${firstSense(v.nl)}). Welke vorm hoort in deze zin?`,
          gaps: [{ answers: [gap.answer], ...(feedback.length ? { feedback } : {}) }],
        };
      }),
    });
  }
  return exercises;
}

/**
 * Regelhints voor vragen waar je iets typt: een eigen `help` gaat voor, dan een `help` op oefeningniveau.
 * Geeft het vraagtype zelf geen hint (invullen, zinsbouw met vast begin), dan de `hint` van de
 * grammaticakaart van het topic. Bij keuzevragen geen hint.
 */
const CARD_HINT_TYPES = new Set(['gap', 'order']);

function withHelp(ex, cardHints = new Map()) {
  const help = (it) => {
    if (it.help || selfChecking(it) || !isGradable(it)) return it.help;
    if (ex.help) return ex.help;
    // De kaarthint (een regel over vorm of woordvolgorde) past alleen bij invullen en zinsbouw.
    return CARD_HINT_TYPES.has(it.type) && !hintFor(it) ? cardHints.get(it.topic ?? ex.topic) : undefined;
  };
  return { ...ex, items: (ex.items ?? []).map((it) => { const h = help(it); return h && h !== it.help ? { ...it, help: h } : it; }) };
}

export function buildChapter(raw, opts = {}) {
  const sections = (raw.sections ?? []).map((s) => ({ ...s, exercises: (s.exercises ?? []).map((ex) => withHelp(ex, opts.cardHints)) }));
  const generated = vocabExercises(raw.vocab, raw.chapter, opts).map((ex) => withHelp(ex, opts.cardHints));
  if (generated.length) {
    // De eerste woordenoefening („Wat betekent het?”) komt vooraan: de woorden heb je nodig in de
    // oefeningen. Op de B-site aan het begin van „Ord och fraser”, anders in een eigen onderdeel.
    const [first, ...rest] = generated;
    const ord = sections.find((s) => s.id === 'ord');
    if (ord) ord.exercises.unshift(first);
    else sections.unshift({ id: 'woorden', title: 'Woorden', intro: 'Eerst de woorden van dit hoofdstuk, in rondes van 10. De andere woordenoefeningen staan onderaan.', exercises: [first] });
    if (rest.length) {
      let w = sections.find((s) => s.id === 'woordenschat');
      if (!w) {
        w = { id: 'woordenschat', title: 'Woordenschat', exercises: [] };
        sections.push(w);
      }
      w.exercises.push(...rest);
    }
  }
  const exercises = sections.flatMap((s) => s.exercises);
  return { ...raw, sections, exercises, grammar: raw.grammar ?? [] };
}

export function buildCourse(index, rawChapters) {
  const hasCard = (id) => rawChapters.some((c) => c.grammar?.some((g) => g.id === id));
  const nounTopic = hasCard('substantiv') ? 'substantiv' : 'woordenschat';
  const pluralTopic = hasCard('plural') ? 'plural' : 'woordenschat';
  const pluralFrom = rawChapters.find((c) => c.grammar?.some((g) => g.id === 'plural'))?.chapter ?? 0;
  const cardHints = new Map(rawChapters.flatMap((c) => (c.grammar ?? []).filter((g) => g.hint).map((g) => [g.id, g.hint])));
  const byNo = new Map(rawChapters.map((c) => [c.chapter, buildChapter(c, { nounTopic, pluralTopic, pluralFrom, cardHints })]));
  return index.chapters.map((meta) => ({
    ...meta,
    ...(byNo.get(meta.chapter) ?? {}),
    title: `Hoofdstuk ${meta.chapter}`,
    available: byNo.has(meta.chapter),
  }));
}
