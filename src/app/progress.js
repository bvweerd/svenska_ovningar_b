// The progress for the rest of the app: the same functions as always, now as a thin layer over the
// store (app/store.js) and the pure functions in core/progress/. A function that changes something calls
// store.update; whoever wants to know that something changed uses progressStore.subscribe.
import { STORAGE_PREFIX } from '../config.js';
import * as storage from '../platform/storage.js';
import { hashItem } from '../core/hash.js';
import { createStore } from './store.js';
import * as schema from '../core/progress/schema.js';
import * as srs from '../core/progress/srs.js';
import * as rec from '../core/progress/record.js';
import * as cando from '../core/progress/cando.js';
import * as extras from '../core/progress/extras.js';
import * as history from '../core/progress/history.js';
import { mergeStates } from '../core/progress/merge.js';
import * as placement from '../core/progress/placement.js';
import * as level from '../core/progress/level-test.js';
import { course, openChapters, practiceEntries } from './content.js';
import { clearTexts } from './texts.js';
import { clearRuns } from './exam-runs.js';

export const KEY = `${STORAGE_PREFIX}:progress:v2`;
export const progressStore = createStore({ storage, key: KEY, oldKey: `${STORAGE_PREFIX}:progress:v1` });
const load = () => progressStore.get();
const update = (fn, reason) => progressStore.update(fn, reason);

export { hashItem, mergeStates };
export const { answerHash, parseProgress } = schema;
export const { INTERVALS, DAILY_GOAL, FIRST_BOX, today, nextSrs, pickReview } = srs;
export const { CANDO_BOX, CANDO_SHARE, canDoItems } = cando;

// ---------- Items and rounds ----------
/**
 * @param opts { outside: true } if the item was done outside its own exercise (test, mix, review).
 * In the review: once everything that was due is done, the daily goal is reached too (see withGoalDay).
 */
export const recordItem = (ch, ex, idx, status, opts) => void update((s) => {
  const entries = practiceEntries();
  const next = history.withBoxDay(rec.recordItem(s, ch, ex, idx, status, opts), entries, opts?.now);
  return opts?.review ? srs.withGoalDay(next, opts.now, srs.dueItems(next, entries).length) : next;
});
export const runState = (ch, ex) => rec.runState(load(), ch, ex);
export const pickRound = (ch, ex, size, rand) => rec.pickRound(load(), ch, ex, size, rand);
export const roundProgress = (ch, ex) => rec.roundProgress(load(), ch, ex);
export const openItems = (ch, ex) => rec.openItems(load(), ch, ex);
export const startRun = (ch, ex, pick = null) => void update((s) => rec.startRun(s, ch, ex, pick));
/** Current round of an exercise (starts a new one if needed). → { run, partial } */
export function prepareRun(ch, ex, opts) {
  const before = load();
  const out = rec.prepareRun(before, ch, ex, opts);
  if (out.state !== before) progressStore.set(out.state);
  return { run: out.run, partial: out.partial };
}
export const { isRoundBased } = rec;
export function completeRun(ch, ex) {
  const out = rec.completeRun(load(), ch, ex);
  progressStore.set(out.state);
  return { score: out.score, total: out.total, firstTry: out.firstTry };
}
export const getResult = (ch, exId) => rec.getResult(load(), ch, exId);
export const chapterProgress = (chapter) => rec.chapterProgress(load(), chapter);
export const weakItems = (chapter) => rec.weakItems(load(), chapter);
export const hasProgress = () => rec.hasProgress(load());

// ---------- Review ----------
export const dueItems = (entries, date) => srs.dueItems(load(), entries, date);
export const srsStats = (entries) => srs.srsStats(load(), entries);
export const streak = () => srs.streak(load());
/** State of the boxes per day, week or month (history.boxHistory), with the current state for today. */
export const boxHistory = (entries, unit, n) => history.boxHistory(load().boxDays, srs.srsStats(load(), entries).slice(1), unit, n);
/** Items you already know (box minBox or higher). */
export const knownEntries = (entries, minBox) => srs.knownEntries(load(), entries, minBox);
/** Number of review items already done today. */
export const reviewedToday = () => srs.reviewedToday(load());
/** How many review items are still left for today's goal (at most DAILY_GOAL). */
export const reviewLeft = (dueCount) => srs.reviewLeft(load(), dueCount);
/** Today's goal: what has been reviewed plus what is still due, at most DAILY_GOAL. */
export const todayGoal = (dueCount) => srs.todayGoal(load(), dueCount);

// ---------- Can-do goals ----------
export const canDoStatus = (ch) => cando.canDoStatus(load(), ch);
/** Newly reached goals (remembered as announced right away). → [{ nr, text }] */
export function newCanDo(ch) {
  const out = cando.newCanDo(load(), ch);
  if (out.fresh.length) progressStore.set(out.state);
  return out.fresh;
}

// ---------- Tests, games, settings ----------
export const saveTest = (ch, score, total, perTopic) => void update((s) => extras.saveTest(s, ch, score, total, perTopic));
export const getTest = (ch) => extras.getTest(load(), ch);
/** Saves a game score; returns whether it is a new record. */
export function saveGame(id, score) {
  const out = extras.saveGame(load(), id, score);
  progressStore.set(out.state);
  return out.record;
}
export const getGame = (id) => extras.getGame(load(), id);
export const saveExam = (key, result) => void update((s) => extras.saveExam(s, key, result));
export const getExam = (key) => extras.getExam(load(), key);
export const getPref = (key, fallback) => extras.getPref(load(), key, fallback);
export const setPref = (key, value) => void update((s) => extras.setPref(s, key, value));
export const setLast = (href, title) => void update((s) => extras.setLast(s, href, title));
export const getLast = () => load().last;

// ---------- Flashcards and dictation ----------
export const rateCard = (ch, dir, sv, known) => void update((s) => extras.rateCard(s, ch, dir, sv, known));
export const pickCards = (ch, dir, words, size, rand) => extras.pickCards(load(), ch, dir, words, size, rand);
export const cardProgress = (ch, dir, words) => extras.cardProgress(load(), ch, dir, words);
export const recordDictation = (say, good) => void update((s) => extras.recordDictation(s, say, good));
export const pickDictation = (says, size, rand) => extras.pickDictation(load(), says, size, rand);
export const dictationProgress = (says) => extras.dictationProgress(load(), says);

// ---------- Placement test ----------
export const { PLACEMENT_SIZE } = placement;
/** Process the result of the placement test. → { passed: [topic], skipped: [ex] } */
export function applyPlacement(ch, results) {
  const out = placement.applyPlacement(load(), ch, results);
  progressStore.set(history.withBoxDay(out.state, practiceEntries()));
  return { passed: out.passed, skipped: out.skipped };
}

// ---------- Level test over all chapters ----------
/** { run?, last? } (see core/progress/schema.js) */
export const levelTest = () => load().levelTest ?? {};
export const startLevelTest = () => void update((s) => level.startTest(s, openChapters()));
export const answerLevelTest = (key, ok) => void update((s) => level.answerTest(s, openChapters(), key, ok));
/** The question to answer now, or null if no test is in progress. → { key, question, number, step, steps }
 * (step of steps: chapters done) */
export function levelQuestion() {
  const before = load();
  const state = level.resumeTest(before, openChapters());
  if (state !== before) progressStore.set(state);
  const question = level.currentQuestion(state, openChapters());
  if (!question) return null;
  const { run } = state.levelTest;
  return { key: run.now, question, number: run.answers.length + 1, step: level.walk(openChapters(), run.answers).verdicts.size, steps: level.testable(openChapters()).length };
}

// ---------- Reset, convert, export, merge ----------
export function resetProgress() {
  progressStore.set({ ...schema.empty(), ids: true }, 'reset');
  clearTexts();
  clearRuns();
}

/** Convert old progress (by position) to item ids, once. → number converted, or null. */
export function migrateToIds(chapters) {
  const out = schema.migrateToIds(load(), chapters);
  if (out.moved !== null) progressStore.set(out.state);
  return out.moved;
}

/** Convert and spread review cards from before the wider intervals (srs.migrateSrs). → true if something changed. */
export function migrateSrs(chapters = course) {
  const out = srs.migrateSrs(load(), chapters);
  if (out.changed) progressStore.set(out.state);
  return out.changed;
}

export const exportProgress = () => JSON.stringify(load(), null, 2);
/** Copy of the whole progress (for synchronization). */
export const progressSnapshot = () => JSON.parse(JSON.stringify(load()));

/**
 * Merges other progress with that of this device and saves the result.
 * Returns true if something changed on this device.
 */
export function mergeProgress(input, reason = 'sync') {
  const local = load();
  // Convert cards from an older version (other device, old export) right away.
  const merged = history.withBoxDay(srs.migrateSrs(mergeStates(local, parseProgress(input)), course).state, practiceEntries());
  const changed = JSON.stringify(merged) !== JSON.stringify(local);
  if (changed) progressStore.set(merged, reason);
  return changed;
}

/** Imports an export and merges it with what is already there. Throws an error for an invalid file. */
export const importProgress = (text) => mergeProgress(text, 'import');
