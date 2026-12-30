import { describe, it, expect, beforeEach } from 'vitest';
import { STORAGE_PREFIX } from '../src/config.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const P = await import('../src/app/progress.js');

const ex = {
  id: 'oef',
  items: [
    { type: 'gap', text: 'a ___', gaps: [{ answers: ['x'] }] },
    { type: 'gap', text: 'b ___', gaps: [{ answers: ['y'] }] },
    { type: 'free', prompt: 'schrijf' },
  ],
};
const chapter = { chapter: 1, exercises: [ex] };

beforeEach(() => {
  store.clear();
  P.resetProgress();
});

describe('progress', () => {
  it('saves a half-finished exercise and continues there', () => {
    P.startRun(1, ex);
    P.recordItem(1, ex, 0, 'good');
    const run = P.runState(1, ex);
    expect(run.started).toBe(true);
    expect([...run.done.keys()]).toEqual([0]);
    expect(P.chapterProgress(chapter)).toMatchObject({ itemsDone: 1, itemsTotal: 3, completed: 0 });
  });

  it('completes with a score over the whole round (without the writing task)', () => {
    P.startRun(1, ex);
    P.recordItem(1, ex, 0, 'good');
    P.recordItem(1, ex, 1, 'wrong');
    P.recordItem(1, ex, 2, 'free');
    expect(P.completeRun(1, ex)).toEqual({ score: 1, total: 2, firstTry: 1 });
    expect(P.getResult(1, 'oef').best).toBe(0.5);
    expect(P.runState(1, ex).started).toBe(false);
  });

  it('keeps the best score', () => {
    for (const s of ['good', 'wrong']) {
      P.startRun(1, ex);
      P.recordItem(1, ex, 0, 'good');
      P.recordItem(1, ex, 1, s);
      P.completeRun(1, ex);
    }
    expect(P.getResult(1, 'oef').best).toBe(1);
  });

  it('mistakes list: wrong puts it in, right the first time takes it out', () => {
    P.recordItem(1, ex, 1, 'revealed');
    expect(P.weakItems(chapter).map((w) => w.idx)).toEqual([1]);
    P.recordItem(1, ex, 1, 'good');
    expect(P.weakItems(chapter)).toEqual([]);
  });

  it('ignores results when the right answers have changed', () => {
    P.recordItem(1, ex, 0, 'wrong');
    const changed = { ...ex, items: [{ ...ex.items[0], gaps: [{ answers: ['z'] }] }, ex.items[1], ex.items[2]] };
    expect(P.weakItems({ chapter: 1, exercises: [changed] })).toEqual([]);
  });

  it('keeps results when the question text or tip is different', () => {
    P.recordItem(1, ex, 0, 'wrong');
    const changed = { ...ex, items: [{ ...ex.items[0], text: 'anders ___', tip: 'nieuw' }, ex.items[1], ex.items[2]] };
    expect(P.weakItems({ chapter: 1, exercises: [changed] }).length).toBe(1);
  });


  it('export and import', () => {
    P.recordItem(1, ex, 0, 'good');
    const dump = P.exportProgress();
    P.resetProgress();
    expect(P.chapterProgress(chapter).itemsDone).toBe(0);
    P.importProgress(dump);
    expect(P.chapterProgress(chapter).itemsDone).toBe(1);
    expect(() => P.importProgress('{"foo":1}')).toThrow();
  });

  it('takes over old progress (v1)', () => {
    store.clear();
    store.set(`${STORAGE_PREFIX}:progress:v1`, JSON.stringify({ '1/oef': { score: 2, total: 2, best: 1, at: 'x' } }));
    expect(P.getResult(1, 'oef').best).toBe(1);
    expect(store.has(`${STORAGE_PREFIX}:progress:v1`)).toBe(false);
  });

  it('review: right → box up, wrong → two boxes back, right too early → nothing', () => {
    const DAY = 86400000;
    const now = Date.now();
    const ago = (d) => now - d * DAY;
    expect(P.nextSrs(null, 'good', now)).toEqual({ box: 3, due: P.today(10), at: now });
    expect(P.nextSrs(null, 'wrong', now)).toEqual({ box: 1, due: P.today(1), at: now });
    expect(P.nextSrs({ box: 3, due: P.today(0), at: ago(10) }, 'good', now)).toEqual({ box: 4, due: P.today(25), at: now });
    expect(P.nextSrs({ box: 5, due: P.today(0), at: ago(60) }, 'wrong', now)).toEqual({ box: 3, due: P.today(10), at: now });
    expect(P.nextSrs({ box: 2, due: P.today(0), at: ago(4) }, 'revealed', now).box).toBe(1);
    expect(P.nextSrs({ box: 7, due: P.today(0), at: ago(365) }, 'good', now).box).toBe(7);
    // Not due yet: right changes nothing.
    const early = { box: 3, due: P.today(5), at: ago(5) };
    expect(P.nextSrs(early, 'good', now)).toBe(early);
    // Remembered much longer than the waiting time: straight on (40 days ≥ 25 → box 4, so now box 5).
    expect(P.nextSrs({ box: 3, due: P.today(-30), at: ago(40) }, 'good', now).box).toBe(5);
    // Old card without at: the waiting time of the box counts as the elapsed time.
    expect(P.nextSrs({ box: 3, due: P.today(0) }, 'good', now).box).toBe(4);
    expect(P.nextSrs({ box: 2, due: 'x' }, 'free')).toEqual({ box: 2, due: 'x' });
  });

  it('review: a long task with one step wrong stays in its box, with two steps wrong it does not', () => {
    const step = (a) => ({ type: 'gap', text: '___', gaps: [{ answers: [a] }] });
    const longTask = { id: 'taak', items: [{ type: 'steps', steps: ['a', 'b', 'c', 'd'].map(step) }] };
    const shortTask = { id: 'kort', items: [{ type: 'steps', steps: ['a', 'b'].map(step) }] };
    const ch = { chapter: 1, exercises: [longTask, shortTask] };
    const due = (e) => P.dueItems([{ chapter: ch, ex: e, idx: 0, item: e.items[0] }], P.today(9)).length;
    P.recordItem(1, longTask, 0, 'good'); // box 3: in 10 days
    P.recordItem(1, longTask, 0, 'wrong', { share: 0.75 });
    expect(due(longTask)).toBe(0); // same box, waiting time starts again
    P.recordItem(1, longTask, 0, 'revealed', { share: 0.75 });
    expect(due(longTask)).toBe(0);
    P.recordItem(1, longTask, 0, 'wrong', { share: 0.5 });
    expect(due(longTask)).toBe(1); // two boxes back: box 1
    // Short task (2 steps): the normal rule.
    P.recordItem(1, shortTask, 0, 'good');
    P.recordItem(1, shortTask, 0, 'wrong', { share: 0.5 });
    expect(due(shortTask)).toBe(1);
    expect(P.nextSrs({ box: 4, due: P.today(0) }, 'wrong', Date.now(), { slip: true }).box).toBe(4);
    // Shortened task in the review (issue #97): one of the three steps asked wrong → same box.
    const sixSteps = { id: 'lang', items: [{ type: 'steps', steps: ['a', 'b', 'c', 'd', 'e', 'f'].map(step) }] };
    ch.exercises.push(sixSteps);
    P.recordItem(1, sixSteps, 0, 'good');
    P.recordItem(1, sixSteps, 0, 'wrong', { share: 2 / 3, shown: 3 });
    expect(due(sixSteps)).toBe(0);
  });

  it('review: only questions whose date has passed', () => {
    P.recordItem(1, ex, 0, 'good');
    P.recordItem(1, ex, 1, 'wrong');
    const entries = [0, 1].map((idx) => ({ chapter, ex, idx, item: ex.items[idx] }));
    expect(P.dueItems(entries)).toEqual([]);
    expect(P.dueItems(entries, P.today(1)).map((e) => e.idx)).toEqual([1]);
    expect(P.dueItems(entries, P.today(10)).map((e) => e.idx)).toEqual([1, 0]);
    expect(P.srsStats(entries).slice(1, 4)).toEqual([1, 0, 1]);
  });

  it('counts days in a row', () => {
    expect(P.streak()).toEqual({ days: 0, today: false });
    P.recordItem(1, ex, 0, 'good');
    expect(P.streak()).toEqual({ days: 1, today: true });
  });

  it('game records and test scores', () => {
    expect(P.saveGame('x', 5)).toBe(true);
    expect(P.saveGame('x', 3)).toBe(false);
    expect(P.getGame('x').best).toBe(5);
    P.saveTest(1, 15, 20, {});
    P.saveTest(1, 10, 20, {});
    expect(P.getTest(1)).toMatchObject({ best: 0.75, last: 0.5 });
  });
});

describe('question id', () => {
  const withIds = {
    id: 'oef',
    items: [
      { id: 'aaaa', type: 'gap', text: 'a ___', gaps: [{ answers: ['x'] }] },
      { id: 'bbbb', type: 'gap', text: 'b ___', gaps: [{ answers: ['y'] }] },
    ],
  };

  it('progress stays when a question is inserted before it', () => {
    P.recordItem(1, withIds, 1, 'good');
    const inserted = { ...withIds, items: [{ id: 'nieuw', type: 'gap', text: 'n ___', gaps: [{ answers: ['n'] }] }, ...withIds.items] };
    expect(P.chapterProgress({ chapter: 1, exercises: [inserted] }).itemsDone).toBe(1);
    expect(P.runState(1, inserted).total).toBe(3);
  });

  it('converts old progress by position to ids', () => {
    // Old storage: key with the index, hash of the whole question without the id.
    const { id: _a, ...first } = withIds.items[0];
    const { id: _b, ...second } = withIds.items[1];
    store.set(`${STORAGE_PREFIX}:progress:v2`, JSON.stringify({
      v: 2,
      items: {
        '1/oef/0': { s: 'good', at: 1, h: P.hashItem(first) },
        '1/oef/1': { s: 'wrong', at: 1, h: 'verouderd' },
      },
      ex: {},
      srs: { '1/oef/0': { box: 2, due: '2099-01-01', h: P.hashItem(second) } },
    }));
    const moved = P.migrateToIds([{ chapter: 1, exercises: [withIds] }]);
    expect(moved).toBe(1);
    const state = JSON.parse(store.get(`${STORAGE_PREFIX}:progress:v2`));
    expect(Object.keys(state.items)).toEqual(['1/oef/aaaa']);
    expect(state.srs).toEqual({});
    expect(state.ids).toBe(true);
    expect(P.migrateToIds([{ chapter: 1, exercises: [withIds] }])).toBe(null);
  });
});

describe('questions outside the exercise', () => {
  beforeEach(() => store.clear());
  it('do not count as done in the current round, but do count as progress', () => {
    P.resetProgress();
    P.startRun(1, ex);
    P.recordItem(1, ex, 0, 'good', { outside: true });
    expect(P.runState(1, ex).done.size).toBe(0);
    expect(P.chapterProgress({ chapter: 1, exercises: [ex] }).itemsDone).toBe(1);
    P.recordItem(1, ex, 0, 'good');
    expect(P.runState(1, ex).done.size).toBe(1);
  });
  it('importing refuses a file with empty or wrong parts', () => {
    expect(() => P.importProgress(JSON.stringify({ v: 2, items: null, ex: {} }))).toThrow();
    expect(() => P.importProgress(JSON.stringify({ v: 2, items: {}, ex: {}, srs: [] }))).toThrow();
    expect(() => P.importProgress(JSON.stringify({ v: 2, items: {}, ex: {}, days: 'x' }))).toThrow();
    expect(() => P.importProgress(JSON.stringify({ v: 2, items: {}, ex: {} }))).not.toThrow();
  });
});

describe('rounds in a long exercise', () => {
  const long = { id: 'lang', items: Array.from({ length: 6 }, (_, i) => ({ id: `w${i}`, type: 'gap', text: `${i} ___`, gaps: [{ answers: [`x${i}`] }] })) };
  beforeEach(() => { store.clear(); P.resetProgress(); });
  it('picks new questions first, then wrong ones', () => {
    P.recordItem(1, long, 0, 'good');
    P.recordItem(1, long, 1, 'wrong');
    P.recordItem(1, long, 2, 'good');
    P.recordItem(1, long, 3, 'good');
    expect(P.pickRound(1, long, 3)).toEqual([1, 4, 5]);
  });
  it('does not fill up a round with questions that are already right', () => {
    for (let i = 0; i < 5; i++) P.recordItem(1, long, i, 'good');
    expect(P.pickRound(1, long, 3)).toEqual([5]);
    P.recordItem(1, long, 5, 'good');
    expect(P.pickRound(1, long, 3)).toHaveLength(3);
  });
  it('keeps track of how many words you have had over all rounds', () => {
    expect(P.roundProgress(1, long)).toEqual({ total: 6, seen: 0, fresh: 6, wrong: 0 });
    P.recordItem(1, long, 0, 'good');
    P.recordItem(1, long, 1, 'wrong');
    expect(P.roundProgress(1, long)).toEqual({ total: 6, seen: 2, fresh: 4, wrong: 1 });
    for (let i = 1; i < 6; i++) P.recordItem(1, long, i, 'good');
    expect(P.roundProgress(1, long)).toEqual({ total: 6, seen: 6, fresh: 0, wrong: 0 });
  });
  it('the round counts only the chosen questions and the progress is kept', () => {
    P.startRun(1, long, [4, 5]);
    let run = P.runState(1, long);
    expect(run.total).toBe(2);
    expect(run.inRound(4)).toBe(true);
    expect(run.inRound(0)).toBe(false);
    P.recordItem(1, long, 4, 'good');
    P.recordItem(1, long, 5, 'wrong');
    run = P.runState(1, long);
    expect(run.done.size).toBe(2);
    expect(P.completeRun(1, long)).toEqual({ score: 1, total: 2, firstTry: 1 });
    P.startRun(1, long);
    expect(P.runState(1, long).total).toBe(6);
  });
});

describe('completing a round in a long exercise', () => {
  const long = { id: 'lang2', items: Array.from({ length: 4 }, (_, i) => ({ id: `v${i}`, type: 'gap', text: `${i} ___`, gaps: [{ answers: [`y${i}`] }] })) };
  const ch = { chapter: 1, exercises: [long] };
  beforeEach(() => { store.clear(); P.resetProgress(); });
  it('is only completed when every question has been done once', () => {
    P.startRun(1, long, [0, 1]);
    P.recordItem(1, long, 0, 'good');
    P.recordItem(1, long, 1, 'good');
    expect(P.completeRun(1, long)).toEqual({ score: 2, total: 2, firstTry: 2 });
    expect(P.getResult(1, 'lang2').completedAt).toBeUndefined();
    expect(P.chapterProgress(ch).completed).toBe(0);
    P.startRun(1, long, [2, 3]);
    P.recordItem(1, long, 2, 'good');
    P.recordItem(1, long, 3, 'wrong');
    P.completeRun(1, long);
    const res = P.getResult(1, 'lang2');
    expect(res.completedAt).toBeTruthy();
    expect(res.best).toBe(0.75); // 3 of the 4 words right the first time, over the whole exercise
    expect(res.pick).toBeUndefined();
  });
});

describe('flashcards and dictation', () => {
  beforeEach(() => { store.clear(); P.resetProgress(); });
  const words = ['en bil', 'ett hus', 'en katt', 'en hund'];
  it('piles: first new, then not known yet, then review', () => {
    P.rateCard(1, 'sv', 'en bil', true);
    P.rateCard(1, 'sv', 'ett hus', false);
    expect(P.pickCards(1, 'sv', words, 10).sort()).toEqual(['en hund', 'en katt', 'ett hus']);
    expect(P.cardProgress(1, 'sv', words)).toEqual({ total: 4, known: 1, unknown: 1, fresh: 2 });
    expect(P.cardProgress(1, 'nl', words).fresh).toBe(4);
    for (const w of words) P.rateCard(1, 'sv', w, true);
    expect(P.pickCards(1, 'sv', words, 2)).toHaveLength(2);
    expect(P.cardProgress(1, 'sv', words)).toEqual({ total: 4, known: 4, unknown: 0, fresh: 0 });
  });
  it('flashcards do not count as an answer in an exercise', () => {
    P.rateCard(1, 'sv', 'en bil', true);
    expect(Object.keys(JSON.parse(store.get(P.KEY)).items)).toHaveLength(0);
  });
  it('dictation: first new, then wrong', () => {
    const says = ['Hej.', 'Tack.', 'Hej då.'];
    P.recordDictation('Hej.', true);
    P.recordDictation('Tack.', false);
    expect(P.pickDictation(says, 1)).toEqual(['Hej då.']);
    expect(P.pickDictation(says, 5).sort()).toEqual(['Hej då.', 'Tack.']);
    expect(P.dictationProgress(says)).toEqual({ total: 3, seen: 2, wrong: 1 });
  });
});

describe('can-do goals', () => {
  const items = Array.from({ length: 5 }, (_, i) => ({ id: `k${i}`, type: 'gap', text: `${i} ___`, gaps: [{ answers: [`a${i}`] }] }));
  const exercise = { id: 'kd', topic: 'presens', items: [...items, { id: 'vrij', type: 'free', prompt: 'schrijf' }] };
  const ch = { chapter: 7, exercises: [exercise], canDo: [{ text: 'Ik kan het', topics: ['presens'] }] };
  // Round r on the day the questions are due again (0, 10, 35 days: the waiting times of box 3 and 4).
  const DAY = 86400000;
  const start = Date.now();
  const at = [0, 10, 35, 95];
  const goodTimes = (n, upTo = items.length, from = 0) => {
    for (let r = from; r < from + n; r++) for (let i = 0; i < upTo; i++) P.recordItem(7, exercise, i, 'good', { now: start + at[r] * DAY });
  };

  it('counts only gradable questions on the topics', () => {
    expect(P.canDoStatus(ch)).toEqual([{ text: 'Ik kan het', total: 5, seen: 0, known: 0, share: 0, done: false }]);
    P.recordItem(7, exercise, 0, 'wrong');
    expect(P.canDoStatus(ch)[0]).toMatchObject({ seen: 1, known: 0 });
  });

  it('reached only when 80% of the questions are in box 4 or higher', () => {
    goodTimes(1); // right the first time: box 3
    expect(P.canDoStatus(ch)[0].done).toBe(false);
    for (let i = 0; i < items.length; i++) P.recordItem(7, exercise, i, 'good', { now: start + 2 * 3600000 }); // once more on the same day: does not count
    expect(P.canDoStatus(ch)[0]).toMatchObject({ known: 0, done: false });
    goodTimes(1, 3, 1); // 3 of 5 in box 4: 60%
    expect(P.canDoStatus(ch)[0]).toMatchObject({ known: 3, done: false });
    goodTimes(1, 4, 1); // question 4 now in box 4 too: 4 of 5 = 80%
    expect(P.canDoStatus(ch)[0]).toMatchObject({ known: 4, done: true });
  });

  it('a mistake puts a question back', () => {
    goodTimes(2);
    P.recordItem(7, exercise, 0, 'wrong', { now: start + 36 * DAY });
    P.recordItem(7, exercise, 1, 'revealed', { now: start + 36 * DAY });
    expect(P.canDoStatus(ch)[0]).toMatchObject({ known: 3, done: false });
  });

  it('newCanDo reports a reached goal once', () => {
    expect(P.newCanDo(ch)).toEqual([]);
    goodTimes(2);
    expect(P.newCanDo(ch)).toEqual([{ nr: 1, text: 'Ik kan het' }]);
    expect(P.newCanDo(ch)).toEqual([]);
  });
});

describe('merging (import and synchronisation)', () => {
  const st = (over) => ({ v: 2, items: {}, ex: {}, last: null, srs: {}, days: [], tests: {}, games: {}, prefs: {}, cards: {}, dictee: {}, t: {}, ...over });

  it('keeps the last attempt per question, with the box that goes with it', () => {
    const a = st({
      items: { '1/oef/a': { s: 'good', at: 100, h: 'x' }, '1/oef/b': { s: 'wrong', at: 300, h: 'x' } },
      srs: { '1/oef/a': { box: 3, due: '2026-01-01', h: 'x' }, '1/oef/b': { box: 1, due: '2026-01-02', h: 'x' } },
    });
    const b = st({
      items: { '1/oef/a': { s: 'wrong', at: 200, h: 'x' }, '1/oef/b': { s: 'good', at: 250, h: 'x' }, '1/oef/c': { s: 'good', at: 1, h: 'x' } },
      srs: { '1/oef/a': { box: 1, due: '2026-02-01', h: 'x' }, '1/oef/b': { box: 4, due: '2026-03-01', h: 'x' }, '1/oef/c': { box: 1, due: '2026-01-05', h: 'x' } },
    });
    const m = P.mergeStates(a, b);
    expect(m.items['1/oef/a'].s).toBe('wrong');
    expect(m.srs['1/oef/a'].box).toBe(1);
    expect(m.items['1/oef/b'].s).toBe('wrong');
    expect(m.srs['1/oef/b'].box).toBe(1);
    expect(m.items['1/oef/c'].s).toBe('good');
    expect(m.srs['1/oef/c']).toBeTruthy();
  });

  it('gives the same result in both directions for exercises', () => {
    const a = st({ ex: { '1/oef': { best: 0.9, score: 5, total: 10, completedAt: 100, at: 100 } }, days: ['2026-01-01', '2026-01-03'] });
    const b = st({ ex: { '1/oef': { best: 0.5, runStart: 200, at: 200 }, '1/twee': { best: 1, at: 5 } }, days: ['2026-01-02'] });
    const ab = P.mergeStates(a, b);
    const ba = P.mergeStates(b, a);
    expect(ab.ex).toEqual(ba.ex);
    expect(ab.ex['1/oef']).toEqual({ best: 0.9, runStart: 200, at: 200 });
    expect(ab.days).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
  });

  it('flashcards and dictation: the newest verdict counts', () => {
    const a = st({ cards: { '1/sv/hej': 'unknown', '1/sv/tack': 'known' }, t: { 'c/1/sv/hej': 10, 'c/1/sv/tack': 50 } });
    const b = st({ cards: { '1/sv/hej': 'known', '1/sv/tack': 'unknown' }, t: { 'c/1/sv/hej': 20, 'c/1/sv/tack': 40 } });
    const m = P.mergeStates(a, b);
    expect(m.cards).toEqual({ '1/sv/hej': 'known', '1/sv/tack': 'known' });
    expect(m.t['c/1/sv/hej']).toBe(20);
  });

  it('settings of this device stay, lists are merged', () => {
    const m = P.mergeStates(
      st({ prefs: { voice: 'a', canDoSeen: ['1-1'] } }),
      st({ prefs: { voice: 'b', verbs: { x: 1 }, canDoSeen: ['2-1'] } }),
    );
    expect(m.prefs).toEqual({ voice: 'a', verbs: { x: 1 }, canDoSeen: ['1-1', '2-1'] });
  });

  it('importing merges instead of overwriting', () => {
    P.recordItem(1, ex, 0, 'good');
    const other = st({ items: { '1/oef/x': { s: 'good', at: 1, h: 'h' } } });
    expect(P.importProgress(JSON.stringify(other))).toBe(true);
    const all = P.progressSnapshot();
    expect(Object.keys(all.items).sort()).toEqual(['1/oef/0', '1/oef/x']);
    expect(P.importProgress(JSON.stringify(other))).toBe(false);
  });

  it('a flashcard gets a time', () => {
    P.rateCard(1, 'sv', 'hej', true);
    expect(P.progressSnapshot().t['c/1/sv/hej']).toBeGreaterThan(0);
  });
});

describe('open questions', () => {
  it('counts questions never done and questions changed', () => {
    expect(P.openItems(1, ex)).toEqual([0, 1, 2]);
    P.recordItem(1, ex, 0, 'good');
    P.recordItem(1, ex, 2, 'free');
    expect(P.openItems(1, ex)).toEqual([1]);
    // Another right answer for question 0: does not count any more.
    const changed = { ...ex, items: [{ ...ex.items[0], gaps: [{ answers: ['z'] }] }, ex.items[1], ex.items[2]] };
    expect(P.openItems(1, changed)).toEqual([0, 1]);
  });
});

describe('partial points for questions with more cells (issue #6)', () => {
  it('a table with 7 out of 10 right counts as 0.7 in the score', async () => {
    const R = await import('../src/core/progress/record.js');
    const { empty } = await import('../src/core/progress/schema.js');
    const ex = { id: 't', items: [{ id: 'a', type: 'table', columns: ['x', 'y'], rows: [['a', { answers: ['b'] }]] }] };
    let s = R.startRun(empty(), 2, ex, null, 1);
    s = R.recordItem(s, 2, ex, 0, 'wrong', { share: 0.7, now: 2 });
    expect(s.items['2/t/a'].p).toBe(0.7);
    const out = R.completeRun(s, 2, ex, 3);
    expect(out.score).toBe(0.7);
    expect(out.firstTry).toBe(0); // partial points: not "right the first time"
    expect(out.state.ex['2/t'].best).toBe(0.7);
  });
});

describe('partial points for a question in steps with a viewed step (issue #32)', () => {
  it('also keeps the part with the status revealed', async () => {
    const R = await import('../src/core/progress/record.js');
    const { empty } = await import('../src/core/progress/schema.js');
    const ex = { id: 't', items: [{ id: 'a', type: 'steps', steps: [{ type: 'translate', prompt: 'x', answers: ['y'] }, { type: 'translate', prompt: 'x', answers: ['z'] }] }] };
    let s = R.startRun(empty(), 2, ex, null, 1);
    s = R.recordItem(s, 2, ex, 0, 'revealed', { share: 0.5, now: 2 });
    expect(s.items['2/t/a']).toMatchObject({ s: 'revealed', p: 0.5 });
    expect(R.completeRun(s, 2, ex, 3).score).toBe(0.5);
  });
});

describe('daily goal of the review (derived from the answers)', () => {
  it('counts only review answers of today', async () => {
    const R = await import('../src/core/progress/record.js');
    const S = await import('../src/core/progress/srs.js');
    const { empty } = await import('../src/core/progress/schema.js');
    const exr = { id: 'h', items: [{ id: 'a', type: 'translate', prompt: 'x', answers: ['y'] }, { id: 'b', type: 'translate', prompt: 'x', answers: ['z'] }] };
    const now = Date.now();
    let s = R.recordItem(empty(), 1, exr, 0, 'good', { outside: true, review: true, now });
    s = R.recordItem(s, 1, exr, 1, 'good', { outside: true, now }); // mix, not review
    expect(S.reviewedToday(s, now)).toBe(1);
    expect(S.reviewedToday(s, now + 2 * 86400000)).toBe(0);
    expect(S.reviewLeft(s, 100, now)).toBe(S.DAILY_GOAL - 1);
    expect(S.reviewLeft(s, 3, now)).toBe(3);
    expect(S.todayGoal(s, 3, now)).toBe(4);
    expect(S.todayGoal(s, 100, now)).toBe(S.DAILY_GOAL);
    // Daily goal: DAILY_GOAL questions, or everything that was ready.
    expect(S.withGoalDay(s, now, 5).goalDays).toEqual([]);
    expect(S.withGoalDay(s, now, 0).goalDays).toEqual([S.today(0, now)]);
    expect(S.withGoalDay(empty(), now, 0).goalDays).toEqual([]);
  });
});

describe('prepareRun (starting a round)', () => {
  it('long exercise: a round; completed with a new question: only that one', async () => {
    const R = await import('../src/core/progress/record.js');
    const { empty } = await import('../src/core/progress/schema.js');
    const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, type: 'translate', prompt: 'x', answers: [`a${i}`] }));
    const longEx = { id: 'l', roundSize: 3, items: mk(7) };
    const a = R.prepareRun(empty(), 1, longEx, { now: 1 });
    expect(a.partial).toBe(true);
    expect(a.run.total).toBe(3);
    const shortEx = { id: 'k', items: mk(2) };
    let s = R.prepareRun(empty(), 1, shortEx, { now: 1 }).state;
    s = R.recordItem(s, 1, shortEx, 0, 'good', { now: 2 });
    s = R.recordItem(s, 1, shortEx, 1, 'good', { now: 2 });
    s = R.completeRun(s, 1, shortEx, 3).state;
    const extended = { id: 'k', items: [...shortEx.items, { id: 'nieuw', type: 'translate', prompt: 'x', answers: ['n'] }] };
    const b = R.prepareRun(s, 1, extended, { now: 4 });
    expect(b.run.total).toBe(1);
    expect(b.run.inRound(2)).toBe(true);
    // Round in progress: do not start anything new.
    expect(R.prepareRun(b.state, 1, extended, { now: 5 }).state).toBe(b.state);
  });
});

describe('merging: continue where you were', () => {
  it('a time far in the future does not win', async () => {
    const { mergeStates } = await import('../src/core/progress/merge.js');
    const { empty } = await import('../src/core/progress/schema.js');
    const now = 1_000_000_000_000;
    const a = { ...empty(), last: { href: '#/k/2/o/x', at: now - 1000 } };
    const b = { ...empty(), last: { href: '#/k/1/o/eerste', at: now + 10 * 86400000 } };
    expect(mergeStates(a, b, now).last.href).toBe('#/k/2/o/x');
  });
});

describe('placement test', () => {
  it('right → box 3; topic completely right → exercises completed', async () => {
    const { applyPlacement, PLACED_BOX } = await import('../src/core/progress/placement.js');
    const { empty } = await import('../src/core/progress/schema.js');
    const mk = (p, n) => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, type: 'translate', prompt: 'x', answers: [`${p}${i}`] }));
    const a = { id: 'a', topic: 'tA', items: mk('a', 3) };
    const b = { id: 'b', topic: 'tB', items: mk('b', 3) };
    const ch = { chapter: 4, exercises: [a, b] };
    const out = applyPlacement(empty(), ch, [
      { ex: a, idx: 0, ok: true }, { ex: a, idx: 1, ok: true },
      { ex: b, idx: 0, ok: true }, { ex: b, idx: 1, ok: false },
    ], 1000);
    expect(out.passed).toEqual(['tA']);
    expect(out.skipped.map((e) => e.id)).toEqual(['a']);
    expect(out.state.ex['4/a']).toMatchObject({ completedAt: 1000, placed: 1 });
    expect(out.state.ex['4/b']).toBeUndefined();
    expect(out.state.srs['4/b/b0'].box).toBe(PLACED_BOX);
    expect(out.state.srs['4/b/b1']).toBeUndefined();
  });

  it('skipped exercise: questions count as done; finishing it yourself makes it your own result', async () => {
    const { applyPlacement } = await import('../src/core/progress/placement.js');
    const { empty } = await import('../src/core/progress/schema.js');
    const R = await import('../src/core/progress/record.js');
    const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, type: 'translate', prompt: 'x', answers: [`a${i}`] }));
    const a = { id: 'a', topic: 'tA', items: mk(4) };
    const ch = { chapter: 4, exercises: [a] };
    let { state } = applyPlacement(empty(), ch, [{ ex: a, idx: 0, ok: true }, { ex: a, idx: 1, ok: true }], 1000);
    expect(R.chapterProgress(state, ch)).toMatchObject({ itemsDone: 4, itemsTotal: 4, completed: 1 });
    // Do it yourself after all: only the questions that were still open.
    ({ state } = R.prepareRun(state, 4, a, { now: 2000 }));
    expect(R.runState(state, 4, a).total).toBe(2);
    state = R.recordItem(state, 4, a, 2, 'good', { now: 2100 });
    state = R.recordItem(state, 4, a, 3, 'good', { now: 2200 });
    ({ state } = R.completeRun(state, 4, a, 2300));
    expect(state.ex['4/a'].placed).toBeUndefined();
    expect(state.ex['4/a']).toMatchObject({ completedAt: 2300, best: 1 });
  });
});

describe('review cards: one per word, converting and spreading', async () => {
  const S = await import('../src/core/progress/srs.js');
  const R = await import('../src/core/progress/record.js');
  const M = await import('../src/core/progress/merge.js');
  const { empty, srsKey, answerHash } = await import('../src/core/progress/schema.js');
  const DAY = 86400000;
  const w = (id) => ({ id, type: 'translate', prompt: id, answers: [id] });
  const nlsv = { id: 'woorden-nl-sv', generated: true, items: [w('hus'), w('bil')] };
  const sentenceEx = { id: 'woorden-in-zin', generated: true, items: [w('hus'), w('bil')] };
  const gram = { id: 'gram', items: [w('a'), w('b'), w('c')] };
  const chapter = { chapter: 3, available: true, exercises: [nlsv, sentenceEx, gram] };
  const entries = chapter.exercises.flatMap((ex) => ex.items.map((item, idx) => ({ chapter, ex, idx, item })));

  it('the questions about one word share one card', () => {
    expect(srsKey(3, nlsv, 0)).toBe('3/woord/hus');
    expect(srsKey(3, sentenceEx, 0)).toBe('3/woord/hus');
    expect(srsKey(3, gram, 0)).toBe('3/gram/a');
    const now = Date.now();
    let s = R.recordItem(empty(), 3, nlsv, 0, 'good', { now });
    s = R.recordItem(s, 3, sentenceEx, 0, 'good', { now }); // same day: does not count twice
    expect(s.srs['3/woord/hus']).toEqual({ box: 3, due: S.today(10, now), at: now });
    s = R.recordItem(s, 3, sentenceEx, 0, 'wrong', { now: now + 1000 }); // the sentence goes wrong: back
    expect(s.srs['3/woord/hus'].box).toBe(1);
    // On the day itself one review question per word: the form that was done longest ago.
    const due = S.dueItems(s, entries, S.today(1, now));
    expect(due.map((e) => `${e.ex.id}/${e.item.id}`)).toEqual(['woorden-nl-sv/hus']);
  });

  it('review: recognition only (receptive) only when there is nothing else', () => {
    const svnl = { id: 'woorden-sv-nl', generated: true, receptive: true, items: [w('hus'), w('bil')] };
    const ch = { chapter: 3, available: true, exercises: [svnl, nlsv] };
    const all = ch.exercises.flatMap((ex) => ex.items.map((item, idx) => ({ chapter: ch, ex, idx, item })));
    const now = Date.now();
    let s = R.recordItem(empty(), 3, nlsv, 0, 'wrong', { now: now - 2 * DAY }); // NL→SV done last…
    s = R.recordItem(s, 3, svnl, 0, 'good', { now: now - 3 * DAY }); // …recognition longer ago
    expect(S.dueItems(s, all).map((e) => e.ex.id)).toEqual(['woorden-nl-sv']);
    // If there is only the recognition question, then that one.
    expect(S.dueItems(s, all.filter((e) => e.ex === svnl)).map((e) => e.ex.id)).toEqual(['woorden-sv-nl']);
  });

  it('review: a regular definite form (lastResort) only when there is nothing else', () => {
    const enett = { id: 'woorden-en-ett', generated: true, items: [{ ...w('hus'), lastResort: true }, w('bil')] };
    const ch = { chapter: 7, available: true, exercises: [enett, nlsv] };
    const all = ch.exercises.flatMap((ex) => ex.items.map((item, idx) => ({ chapter: ch, ex, idx, item })));
    const now = Date.now();
    let s = empty();
    for (const i of [0, 1]) s = R.recordItem(s, 7, nlsv, i, 'wrong', { now: now - 2 * DAY }); // en/ett was never done
    const due = Object.fromEntries(S.dueItems(s, all).map((e) => [e.item.id, e.ex.id]));
    expect(due).toEqual({ hus: 'woorden-nl-sv', bil: 'woorden-en-ett' });
    expect(S.dueItems(s, all.filter((e) => e.ex === enett))).toHaveLength(2);
    // The mark is no part of the answer: progress stays.
    expect(answerHash({ ...w('hus'), lastResort: true })).toBe(answerHash(w('hus')));
  });

  it('lowest box first', () => {
    const s = { ...empty(), srs: {
      '3/gram/a': { box: 4, due: '2020-01-01', at: 1, h: answerHash(gram.items[0]) },
      '3/gram/b': { box: 1, due: '2020-02-01', at: 1, h: answerHash(gram.items[1]) },
    } };
    expect(S.dueItems(s, entries).map((e) => e.item.id)).toEqual(['b', 'a']);
  });

  it('converts old cards: boxes one up, words together, what is already past is spread', () => {
    const now = Date.now();
    const h = (ex, i) => answerHash(ex.items[i]);
    const old = { ...empty(),
      items: {
        '3/woorden-nl-sv/hus': { s: 'good', at: now - 50 * DAY, h: h(nlsv, 0) },
        '3/woorden-in-zin/hus': { s: 'good', at: now - 2 * DAY, h: h(sentenceEx, 0) },
        '3/gram/a': { s: 'good', at: now - 1 * DAY, h: h(gram, 0) },
        '3/gram/b': { s: 'wrong', at: now - 30 * DAY, h: h(gram, 1) },
      },
      srs: {
        '3/woorden-nl-sv/hus': { box: 5, due: '2020-01-01', h: h(nlsv, 0) },
        '3/woorden-in-zin/hus': { box: 2, due: '2020-01-01', h: h(sentenceEx, 0) },
        '3/gram/a': { box: 3, due: '2020-01-01', h: h(gram, 0) },
        '3/gram/b': { box: 1, due: '2020-01-01', h: h(gram, 1) },
        '9/weg/x': { box: 2, due: '2020-01-01', h: 'oud' },
      } };
    const { state, changed } = S.migrateSrs(old, [chapter], now);
    expect(changed).toBe(true);
    // Word: the question done last counts (box 2 → 3, two days ago: back in eight days).
    expect(state.srs['3/woord/hus']).toEqual({ box: 3, at: now - 2 * DAY, due: S.today(8, now) });
    expect(state.srs['3/woorden-nl-sv/hus']).toBeUndefined();
    expect(state.srs['3/woorden-in-zin/hus']).toBeUndefined();
    // Box 3 → 4, done yesterday: in 24 days.
    expect(state.srs['3/gram/a']).toMatchObject({ box: 4, due: S.today(24, now) });
    // Already past: today (spread, SPREAD per day).
    expect(state.srs['3/gram/b']).toMatchObject({ box: 1, due: S.today(0, now) });
    expect(state.srs['9/weg/x'].at).toBe(now);
    // Converting once more changes nothing.
    expect(S.migrateSrs(state, [chapter], now)).toEqual({ state, changed: false });
  });

  it('spreads a large backlog over the coming days', () => {
    const now = Date.now();
    const many = { id: 'veel', items: Array.from({ length: 2 * S.SPREAD + 5 }, (_, i) => w(`v${i}`)) };
    const ch = { chapter: 4, exercises: [many] };
    const srs = Object.fromEntries(many.items.map((it, i) => [`4/veel/${it.id}`, { box: 1, due: '2020-01-01', h: answerHash(it) }]));
    const items = Object.fromEntries(many.items.map((it) => [`4/veel/${it.id}`, { s: 'wrong', at: now - 9 * DAY, h: answerHash(it) }]));
    const { state } = S.migrateSrs({ ...empty(), items, srs }, [ch], now);
    const per = {};
    for (const r of Object.values(state.srs)) per[r.due] = (per[r.due] ?? 0) + 1;
    expect(per).toEqual({ [S.today(0, now)]: S.SPREAD, [S.today(1, now)]: S.SPREAD, [S.today(2, now)]: 5 });
  });

  it('also spreads what was learned in the same week (no peak in ten days)', () => {
    const now = Date.now();
    const many = { id: 'week', items: Array.from({ length: 3 * S.SPREAD }, (_, i) => w(`p${i}`)) };
    const ch = { chapter: 5, exercises: [many] };
    const items = Object.fromEntries(many.items.map((it) => [`5/week/${it.id}`, { s: 'good', at: now - DAY, h: answerHash(it) }]));
    const srs = Object.fromEntries(many.items.map((it) => [`5/week/${it.id}`, { box: 2, due: '2099-01-01', h: answerHash(it) }]));
    const { state } = S.migrateSrs({ ...empty(), items, srs }, [ch], now);
    const per = {};
    for (const r of Object.values(state.srs)) per[r.due] = (per[r.due] ?? 0) + 1;
    // Box 2 → 3: learned yesterday, so in 9 days; after that SPREAD per day.
    expect(per).toEqual({ [S.today(9, now)]: S.SPREAD, [S.today(10, now)]: S.SPREAD, [S.today(11, now)]: S.SPREAD });
  });

  it('merging: a new card goes before an old one, two new ones: the last', () => {
    const a = { ...empty(), srs: { '3/woord/hus': { box: 4, due: 'x', at: 200 }, '3/gram/a': { box: 4, due: 'x', at: 5, h: 'h' } } };
    const b = { ...empty(), srs: { '3/woord/hus': { box: 1, due: 'y', at: 300 }, '3/gram/a': { box: 2, due: 'y', h: 'h' } } };
    expect(M.mergeStates(a, b).srs['3/woord/hus'].at).toBe(300);
    expect(M.mergeStates(b, a).srs['3/woord/hus'].at).toBe(300);
    expect(M.mergeStates(a, b).srs['3/gram/a'].box).toBe(4);
    expect(M.mergeStates(b, a).srs['3/gram/a'].box).toBe(4);
  });

  it('placement test: a word gets a word card', async () => {
    const { applyPlacement, PLACED_BOX } = await import('../src/core/progress/placement.js');
    const { state } = applyPlacement(empty(), chapter, [{ ex: sentenceEx, idx: 1, ok: true }]);
    expect(state.srs['3/woord/bil'].box).toBe(PLACED_BOX);
    expect(state.srs['3/woord/bil'].h).toBeUndefined();
  });
});

describe('history of the boxes', async () => {
  const H = await import('../src/core/progress/history.js');
  const S = await import('../src/core/progress/srs.js');
  const { empty } = await import('../src/core/progress/schema.js');
  const { mergeStates } = await import('../src/core/progress/merge.js');
  const ex2 = { id: 'g', generated: true, items: [{ id: 'hus', type: 'gap', text: '___', gaps: [{ answers: ['hus'] }] }, { id: 'bil', type: 'gap', text: '___', gaps: [{ answers: ['bil'] }] }] };
  const ch = { chapter: 1, exercises: [ex2] };
  const entries = ex2.items.map((item, idx) => ({ chapter: ch, ex: ex2, idx, item }));
  const day = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
  const withCards = (cards) => ({ ...empty(), srs: Object.fromEntries(Object.entries(cards).map(([w, box]) => [`1/woord/${w}`, { box, due: '2099-01-01', at: 1 }])) });

  it('saves the state per day, only when it changes', () => {
    let s = H.withBoxDay(empty(), entries, day(2026, 12, 1));
    expect(s.boxDays).toEqual({});
    s = H.withBoxDay({ ...s, srs: withCards({ hus: 3 }).srs }, entries, day(2026, 12, 1));
    expect(s.boxDays).toEqual({ '2026-12-01': [0, 0, 1, 0, 0, 0, 0] });
    expect(H.withBoxDay(s, entries, day(2026, 12, 3))).toBe(s);
    s = H.withBoxDay({ ...s, srs: withCards({ hus: 4, bil: 1 }).srs }, entries, day(2026, 12, 3));
    expect(Object.keys(s.boxDays)).toEqual(['2026-12-01', '2026-12-03']);
  });

  it('gives the state per day, week and month (without a day: the one before)', () => {
    const boxDays = { '2026-11-20': [1, 0, 0, 0, 0, 0, 0], '2026-12-08': [0, 1, 1, 0, 0, 0, 0] };
    const now = day(2026, 12, 10);
    const days = H.boxHistory(boxDays, [0, 0, 1, 1, 0, 0, 0], 'day', 30, now);
    expect(days[0]).toMatchObject({ start: '2026-11-20', counts: [1, 0, 0, 0, 0, 0, 0] });
    expect(days.find((d) => d.start === '2026-12-07').counts).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(days.at(-1)).toMatchObject({ start: '2026-12-10', counts: [0, 0, 1, 1, 0, 0, 0] });
    const weeks = H.boxHistory(boxDays, null, 'week', 26, now);
    expect(weeks.map((w) => w.start)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
    expect(weeks.at(-1).counts).toEqual([0, 1, 1, 0, 0, 0, 0]);
    const months = H.boxHistory(boxDays, null, 'month', 12, now);
    expect(months.map((m) => [m.start, m.end])).toEqual([['2026-11-01', '2026-11-30'], ['2026-12-01', '2026-12-10']]);
    expect(H.boxHistory({}, null, 'day', 30, now)).toEqual([]);
  });

  it('merges: per day the state with the most questions', () => {
    const a = { ...empty(), boxDays: { '2026-12-01': [1, 0, 0, 0, 0, 0, 0] } };
    const b = { ...empty(), boxDays: { '2026-12-01': [0, 2, 0, 0, 0, 0, 0], '2026-12-02': [0, 0, 3, 0, 0, 0, 0] } };
    expect(mergeStates(a, b).boxDays).toEqual(b.boxDays);
    expect(S.srsStats(withCards({ hus: 3 }), entries)[3]).toBe(1);
  });
});
