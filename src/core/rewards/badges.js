// Badges: fixed list, derived from the progress. Pure.
//
// Rules: a badge depends only on what the app itself grades (items, can-do goals, completed exercises,
// tests, dictation, quick rounds), not on the flashcards (single words). Emphasis on mastery and on the
// four strands (reading, listening, speaking and writing, fluency); practice days and daily goals count
// in total, not "in a row", so that a missed day takes nothing away.
// An earned badge stays (state.badges[id] = time), even if the content changes later.
// The ids are fixed, just like item ids: do not change them.
import { canDoStatus } from '../progress/cando.js';
import { chapterDone } from '../progress/record.js';
import { srsStats, FIRST_BOX } from '../progress/srs.js';
import { practiceEntries } from '../content/entries.js';
import { plural } from '../text.js';

const open = (course) => course.filter((c) => c.available);

// Kinds of exercises for the badges per strand (reading, listening, speaking, writing, task).
const KINDS = {
  lezen: (ex) => ex.kind === 'makkelijk' || ex.kind === 'verhaal',
  luisteren: (ex) => !!ex.listen,
  zeggen: (ex) => ex.kind === 'situatie',
  taak: (ex) => ex.kind === 'taak',
  schrijven: (ex) => ex.items?.at(-1)?.type === 'free',
};
const exercisesOf = (course, kind) => open(course).flatMap((ch) => (ch.exercises ?? []).filter(KINDS[kind]).map((ex) => [ch, ex]));
const memoByCourse = (fn) => {
  const memo = new WeakMap();
  return (course) => {
    if (!memo.has(course)) memo.set(course, fn(course));
    return memo.get(course);
  };
};
// Completed by the learner: an exercise skipped by the placement test (placed) does not count here.
const doneOf = (kind) => (s, course) => exercisesOf(course, kind)
  .filter(([ch, ex]) => { const r = s.ex?.[`${ch.chapter}/${ex.id}`]; return r?.completedAt && !r.placed; }).length;
const totalOf = (kind) => memoByCourse((course) => exercisesOf(course, kind).length);

/** Mastered for the badges: correct the first time and then two more times in the review. */
export const MASTERED_BOX = FIRST_BOX + 2;
/** Share of the items of a chapter that must be in box MASTERED_BOX or higher to master the chapter. */
export const CHAPTER_MASTERY = 0.9;
const count = {
  exercises: (s) => Object.values(s.ex ?? {}).filter((r) => r.completedAt).length,
  goals: (s, course) => open(course).reduce((n, ch) => n + canDoStatus(s, ch).filter((x) => x.done).length, 0),
  chapters: (s, course) => open(course).filter((ch) => chapterDone(s, ch)).length,
  // Same count as the boxes on the Statistics page (only current items).
  mastered: (s, course) => srsStats(s, practiceEntries(course)).reduce((n, v, box) => n + (box >= MASTERED_BOX ? v : 0), 0),
  tests80: (s) => Object.values(s.tests ?? {}).filter((t) => t.best >= 0.8).length,
  tests100: (s) => Object.values(s.tests ?? {}).filter((t) => t.best >= 1).length,
  days: (s) => (s.days ?? []).length,
  dictation: (s) => Object.values(s.dictee ?? {}).filter((x) => x === 'good').length,
  game: (s) => Math.max(0, ...Object.values(s.games ?? {}).map((g) => g.best ?? 0)),
  gameBest: (id) => (s) => s.games?.[id]?.best ?? 0,
  goalDays: (s) => (s.goalDays ?? []).length,
  masteredChapters: (s, course) => open(course).filter((ch) => {
    const entries = practiceEntries([ch]);
    if (!entries.length) return false;
    const boxes = srsStats(s, entries);
    return boxes.reduce((n, v, box) => n + (box >= MASTERED_BOX ? v : 0), 0) >= CHAPTER_MASTERY * entries.length;
  }).length,
  lezen: doneOf('lezen'),
  luisteren: doneOf('luisteren'),
  zeggen: doneOf('zeggen'),
  taak: doneOf('taak'),
  schrijven: doneOf('schrijven'),
};

const openChapters = memoByCourse((course) => open(course).length);


/**
 * A series of badges for the same number: bronze, silver, gold.
 * @param max  how much can be reached on this site (course → number): a level above that is not shown.
 */
const tiered = (group, measure, levels, describe, max) => levels.map(([n, title], i) => ({
  id: `${group}-${n}`,
  group,
  tier: levels.length > 1 ? i + 1 : 0,
  title,
  text: describe(n),
  measure,
  goal: n,
  ...(max ? { max } : {}),
}));
const done = (n, one, many) => (n === 1 ? one : many.replace('#', n));

export const BADGES = [
  ...tiered('oefening', count.exercises, [[1, 'Eerste stap'], [25, 'Op dreef'], [100, 'Doorzetter']],
    (n) => (n === 1 ? 'Rond je eerste oefening af.' : `Rond ${n} oefeningen af.`)),
  ...tiered('doelen', count.goals, [[1, 'Doel bereikt'], [10, 'Doelgericht'], [25, 'Kan het allemaal']],
    (n) => `Behaal ${plural(n, 'kan-doen-doel', 'kan-doen-doelen')} (de app vinkt ze af als je de vragen beheerst).`),
  ...tiered('hoofdstuk', count.chapters, [[1, 'Hoofdstuk af'], [3, 'Drie op rij'], [6, 'Halverwege de berg'], [12, 'Bijna alles']],
    (n) => `Maak ${plural(n, 'hoofdstuk', 'hoofdstukken')} helemaal af.`),
  ...tiered('beheerst', count.mastered, [[50, 'Het blijft hangen'], [250, 'Stevig geheugen'], [1000, 'Olifantengeheugen']],
    (n) => `Krijg ${n} vragen in doos ${MASTERED_BOX} of hoger: de eerste keer en daarna nog twee keer in de herhaling in één keer goed.`),
  ...tiered('toets', count.tests80, [[1, 'Geslaagd'], [5, 'Toetsbestendig']],
    (n) => (n === 1 ? 'Haal 80% of meer in een hoofdstuktoets.' : `Haal 80% of meer in ${n} hoofdstuktoetsen.`)),
  ...tiered('foutloos', count.tests100, [[1, 'Foutloos']], () => 'Maak een hoofdstuktoets helemaal foutloos.'),
  ...tiered('dagen', count.days, [[5, 'Vaste gewoonte'], [20, 'Trouwe oefenaar'], [50, 'Volhouder']],
    (n) => `Oefen op ${n} verschillende dagen (hoeven niet achter elkaar).`),
  ...tiered('dictee', count.dictation, [[25, 'Goed geluisterd']], (n) => `Schrijf ${n} zinnen of woorden goed op bij het dictee.`),
  ...tiered('snel', count.game, [[15, 'Snelle denker']], (n) => `Haal ${n} goede antwoorden in één snelle ronde.`),

  // Per strand (Nation): reading, listening, speaking and writing. Only exercises you complete yourself.
  ...tiered('lezen', count.lezen, [[1, 'Boekenwurm'], [10, 'Lezer'], [30, 'Veellezer']],
    (n) => done(n, 'Lees een makkelijke tekst en beantwoord de vragen.', 'Rond # makkelijke teksten af.'), totalOf('lezen')),
  ...tiered('luisteren', count.luisteren, [[1, 'Een en al oor'], [5, 'Goede luisteraar']],
    (n) => done(n, 'Rond een luisteroefening af.', 'Rond # luisteroefeningen af.'), totalOf('luisteren')),
  ...tiered('zeggen', count.zeggen, [[1, 'Wat zeg je?'], [5, 'Gevat'], [12, 'Altijd een antwoord']],
    (n) => done(n, 'Rond een oefening „Wat zeg je?” af.', 'Rond # oefeningen „Wat zeg je?” af.'), totalOf('zeggen')),
  ...tiered('schrijven', count.schrijven, [[1, 'Pen op papier'], [10, 'Schrijver']],
    (n) => done(n, 'Rond een schrijfopdracht af.', 'Rond # schrijfopdrachten af.'), totalOf('schrijven')),
  ...tiered('taak', count.taak, [[1, 'Geregeld'], [5, 'Redt zich overal']],
    (n) => done(n, 'Rond een doeltaak af.', 'Rond # doeltaken af.'), totalOf('taak')),

  // Reviewing and remembering.
  ...tiered('dagdoel', count.goalDays, [[5, 'Dagelijkse kost'], [25, 'Vaste prik'], [75, 'Huismerk']],
    (n) => `Haal het dagdoel van de dagelijkse herhaling op ${n} dagen (hoeven niet achter elkaar).`),
  ...tiered('hoofdstukbeheerst', count.masteredChapters, [[1, 'Kent het van buiten'], [3, 'Drie in de pocket']],
    (n) => `Krijg in ${plural(n, 'hoofdstuk', 'hoofdstukken')} minstens 9 van de 10 vragen in doos ${MASTERED_BOX} of hoger.`, openChapters),

  // Fluency: per quick round.
  ...tiered('vlot', count.gameBest('vlot'), [[25, 'Vlot'], [40, 'Bliksemsnel']],
    (n) => `Haal ${n} goede antwoorden in één ronde Vlot herhalen.`),
  ...tiered('en-ett', count.gameBest('en-ett'), [[25, 'En of ett'], [40, 'Lidwoordkenner']],
    (n) => `Haal ${n} goede antwoorden in één ronde En of ett?.`),

  // All chapters of this site done.
  {
    id: 'hoofdstuk-alle', group: 'alles', tier: 0, title: 'Skål!',
    text: 'Maak alle hoofdstukken van deze site helemaal af.', measure: count.chapters, goal: openChapters,
  },
];

/** Goal of a badge on this site (a number, or derived from the content). */
const goalOf = (b, course) => (typeof b.goal === 'function' ? b.goal(course) : b.goal);
/** Reachable on this site: enough exercises or chapters (the B site, for example, has no target tasks). */
const reachable = (b, course) => goalOf(b, course) > 0 && (!b.max || b.max(course) >= goalOf(b, course));

/** Value of a measure, computed at most once (several badges share the same measure). */
function measurer(state, course) {
  const memo = new Map();
  return (b) => {
    if (!memo.has(b.measure)) memo.set(b.measure, b.measure(state, course));
    return memo.get(b.measure);
  };
}

/** All badges with their state: { …badge, earned, at, done, goal }. */
export function badgeOverview(state, course) {
  const value = measurer(state, course);
  return BADGES.filter((b) => state.badges?.[b.id] || reachable(b, course)).map((b) => {
    const at = state.badges?.[b.id] ?? null;
    const v = value(b);
    const goal = goalOf(b, course);
    return { ...b, earned: !!at || v >= goal, at, done: Math.min(v, goal), goal };
  });
}

/**
 * Badges that are earned now but not in the progress yet. Returns the new state (with the badges
 * in it) and the list of new badges. → { state, fresh }
 */
export function awardBadges(state, course, now = Date.now()) {
  const have = state.badges ?? {};
  const value = measurer(state, course);
  const fresh = BADGES.filter((b) => !have[b.id] && reachable(b, course) && value(b) >= goalOf(b, course));
  if (!fresh.length) return { state, fresh };
  const badges = { ...have, ...Object.fromEntries(fresh.map((b) => [b.id, now])) };
  return { state: { ...state, badges }, fresh };
}
