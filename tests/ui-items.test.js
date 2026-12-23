// @vitest-environment happy-dom
// Every question of the course in the real renderer: draw it, have the right answer filled in (reveal), and
// checking must give "right". Then the same question in the question card: a wrong answer gives a tip.
import { describe, it, expect, beforeEach } from 'vitest';
import { STORAGE_PREFIX } from '../src/config.js';
import { course } from '../src/app/content.js';
import { RENDERERS } from '../src/ui/items/index.js';
import { itemCard } from '../src/ui/items/item-card.js';
import { expand } from '../src/core/check/normalize.js';

const ctx = (ch) => ({ topic: null, findTopic: () => null, ref: { ch: ch.chapter, ex: 'x', idx: 0 }, onSkip: () => {} });

const first = (p) => expand(String(p))[0];
const clean = (w) => w.replace(/^[„”"'«(]+|[.,!?;:…”"'»)]+$/g, '').toLowerCase();

/** Puts text in an input field like a user does (with an input event). */
function type(input, text) {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Choose an option (happy-dom sends no change event on a click). */
function pick(radio) {
  radio.checked = true;
  radio.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Switch to typing instead of tiles, if the question shows tiles. */
function preferTyping(el) {
  [...el.querySelectorAll('.input-switch')].find((b) => b.textContent === 'Liever typen')?.click();
}

/** Tap tiles in the order of `sentence` (capitals and punctuation do not count). */
function tapTiles(el, sentence) {
  for (const w of sentence.split(/\s+/).map(clean).filter(Boolean)) {
    const chip = [...el.querySelectorAll('.chips.bank .chip:not(.used):not([disabled])')].find((c) => clean(c.textContent) === w);
    chip?.click();
  }
}

/**
 * Answer a question in `el` like a user: choose, type, tap tiles, click a word.
 * Returns false when that does not work for this type; then the test fills in the answer with reveal().
 */
function answer(item, el) {
  const t = item.type;
  if (t === 'mc' || (t === 'listen' && item.options)) {
    pick(el.querySelector(`input[type="radio"][value="${item.answer}"]`));
    return true;
  }
  if (t === 'truefalse') {
    const radio = el.querySelector(`input[type="radio"][value="${item.answer ? 'true' : 'false'}"]`) ?? el.querySelectorAll('input[type="radio"]')[item.answer ? 0 : 1];
    if (!radio) return false;
    pick(radio);
    return true;
  }
  if (t === 'sort') {
    // The right category per row (the rows can be shuffled: search by the text).
    for (const row of el.querySelectorAll('.sort-row')) {
      const text = row.querySelector('.sort-text').textContent.trim();
      const it = item.items.find((x) => x.text.replace(/\*/g, '').trim() === text);
      pick(row.querySelector(`input[value="${it.cat}"]`));
    }
    return true;
  }
  if (t === 'free') {
    type(el.querySelector('textarea, input[type="text"]'), 'Jag heter Bram och jag bor i Västerås.');
    return true;
  }
  if (t === 'findError') {
    el.querySelectorAll('.chips.find-error .chip')[item.wrong[0]].click();
    return true;
  }
  if (t === 'order') {
    // Tiles can be word groups; the start is already there. Lay them in the order of the answer.
    const norm = (s) => s.split(/\s+/).map(clean).filter(Boolean).join(' ');
    let rest = norm(first(item.answers[0]));
    if (item.start) rest = rest.slice(norm(item.start).length).trim();
    const chips = [...el.querySelectorAll('.chips.bank .chip')];
    while (rest) {
      const chip = chips.find((c) => !c.used && (rest === norm(c.textContent) || rest.startsWith(`${norm(c.textContent)} `)));
      if (!chip) break;
      chip.used = true;
      chip.click();
      rest = rest.slice(norm(chip.textContent).length).trim();
    }
    return true;
  }
  if (['translate', 'transform'].includes(t) || (t === 'listen' && !item.options)) {
    const input = el.querySelector('input[type="text"]:not(:disabled), textarea:not(:disabled)');
    if (input) type(input, first((item.answers ?? [item.say])[0]));
    else tapTiles(el, first((item.answers ?? [item.say])[0]).replace(/\[[^\]]*\]/g, ''));
    return true;
  }
  if (t === 'gap') {
    const inputs = el.querySelectorAll('input[type="text"], select');
    item.gaps.forEach((g, k) => inputs[k] && type(inputs[k], first(g.answers[0])));
    return true;
  }
  return false;
}

/** Answer and check until the question is done: steps and find the mistake first give { advance }. */
function play(item, r) {
  const ok = item.type === 'steps' ? answer(item.steps[0], r.el.querySelector('.step')) : answer(item, r.el);
  if (!ok) r.reveal();
  let res = r.check();
  for (let i = 0; i < 20 && res.correct && res.advance; i++) {
    if (item.type === 'steps') {
      const steps = r.el.querySelectorAll('.step');
      const step = item.steps[steps.length - 1];
      if (!answer(step, steps[steps.length - 1])) r.reveal();
    } else r.reveal(); // find the mistake: the corrected sentence
    res = r.check();
  }
  return res;
}

beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe('renderers: every question, the revealed answer is right', () => {
  for (const ch of course.filter((c) => c.available)) {
    it(`chapter ${ch.chapter}`, () => {
      const bad = [];
      for (const ex of ch.exercises) {
        for (const [i, item] of ex.items.entries()) {
          const render = RENDERERS[item.type];
          if (!render) { bad.push(`${ex.id}[${i}]: no renderer for ${item.type}`); continue; }
          const r = render(item, { ...ctx(ch), auto: () => {}, ready: () => {} });
          document.body.append(r.el);
          const res = play(item, r);
          if (!(res.correct || res.neutral)) bad.push(`${ex.id}[${i}] ${item.id ?? ''} ${item.type}: ${JSON.stringify(res).slice(0, 120)}`);
          r.lock();
          r.el.remove();
        }
      }
      expect(bad).toEqual([]);
    });
  }
});

describe('question card: checking, tips, hint and showing the answer', () => {
  const card = (item, extra = {}) => {
    const done = [];
    const ctxCard = { topic: null, findTopic: () => ({ card: { summary: 'De **regel**.' }, href: '#/k/1/g/x' }), ref: { ch: 1, ex: 'x', idx: 0 }, onSkip: () => {}, ...extra };
    const el = itemCard(item, ctxCard, 1, (r) => done.push(r), 'Opdracht');
    document.body.append(el);
    const btn = (text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text && !b.hidden);
    return { el, done, btn, feedback: () => el.querySelector('.feedback') };
  };
  // Questions with one phase (right/wrong with a corrected sentence has two; that one is in the renderer test).
  const simple = ['mc', 'translate', 'transform', 'gap', 'free', 'order'];

  for (const ch of course.filter((c) => c.available)) {
    it(`chapter ${ch.chapter}: right the first time, and wrong → tip → show the answer`, () => {
      const bad = [];
      for (const ex of ch.exercises) {
        for (const item of ex.items.filter((it) => simple.includes(it.type))) {
          // Right the first time.
          let c = card(item);
          answer(item, c.el);
          c.btn('Controleer')?.click();
          c.btn('Klaar')?.click();
          if (!c.done.length) bad.push(`${ex.id} ${item.id} ${item.type}: right answer not completed (${c.feedback().textContent.slice(0, 60)})`);
          else if (item.type !== 'free' && !c.done[0].firstTry) bad.push(`${ex.id} ${item.id}: right answer not right the first time`);
          c.el.remove();

          // Wrong once, then „Toon antwoord” is there already.
          if (!['translate', 'transform', 'gap'].includes(item.type)) continue;
          c = card(item);
          preferTyping(c.el);
          // Only questions where you type (a gap with a choice list has no text field).
          if (!c.el.querySelector('input[type="text"], textarea')) { c.el.remove(); continue; }
          c.el.querySelectorAll('input[type="text"]:not(:disabled), textarea:not(:disabled)').forEach((inp) => type(inp, 'xyz qqq'));
          c.btn('Controleer')?.click();
          if (!c.feedback().classList.contains('bad') || !c.feedback().textContent.trim()) bad.push(`${ex.id} ${item.id}: no error message with text`);
          const reveal = c.btn('Toon antwoord');
          if (!reveal) bad.push(`${ex.id} ${item.id}: no „Toon antwoord” after a mistake`);
          reveal?.click();
          if (!c.done[0]?.revealed) bad.push(`${ex.id} ${item.id}: showing the answer does not complete it`);
          c.el.remove();
        }
      }
      expect(bad).toEqual([]);
    });
  }

  it('steps: „Toon antwoord” shows only that step; you do the rest yourself, with partial points (issue #32)', () => {
    const tr = (answer) => ({ type: 'translate', prompt: 'x', answers: [answer] });
    const item = { id: 'st', type: 'steps', steps: [tr('Jag heter Fleur.'), tr('Jag sjunger ofta.'), tr('Jag bor i Lund.')] };
    const c = card(item);
    const step = () => [...c.el.querySelectorAll('.step')].at(-1);
    const say = (text) => {
      preferTyping(step());
      type(step().querySelector('input[type="text"]:not(:disabled), textarea:not(:disabled)'), text);
      c.btn('Controleer').click();
    };
    say('Jag heter Fleur.');
    for (let i = 0; i < 3; i++) say('xyz qqq');
    c.btn('Toon antwoord').click();
    // Step 2 filled in, step 3 is open and still empty.
    expect(c.el.querySelectorAll('.step').length).toBe(3);
    expect(c.done.length).toBe(0);
    expect(c.btn('Toon antwoord')).toBeUndefined();
    expect(c.feedback().textContent).toContain('volgende stap');
    say('Jag bor i Lund.');
    expect(c.done[0]).toMatchObject({ firstTry: false, revealed: true, answered: true });
    expect(c.done[0].share).toBeCloseTo(2 / 3);
    expect(c.el.classList.contains('is-revealed')).toBe(true);
  });

  it('steps: the rule belongs to the step, no Controleer button for a choice step', () => {
    const found = [];
    const item = { id: 'st', type: 'steps', topic: 'a', steps: [
      { type: 'translate', topic: 'b', prompt: 'x', answers: ['Jag heter Fleur.'] },
      { type: 'mc', prompt: 'x', options: ['ja', 'nej'], answer: 0 },
    ] };
    const c = card(item, { findTopic: (t) => { found.push(t); return { card: { summary: t }, href: '#' }; } });
    preferTyping(c.el);
    for (let i = 0; i < 3; i++) {
      type(c.el.querySelector('input[type="text"]:not(:disabled), textarea:not(:disabled)'), 'xyz qqq');
      c.btn('Controleer').click();
    }
    c.btn('Toon antwoord').click();
    expect(found.at(-1)).toBe('b');
    expect(c.btn('Controleer')).toBeUndefined();
  });

  it('steps: a mistake in one step costs only that step', () => {
    const tr = (answer) => ({ type: 'translate', prompt: 'x', answers: [answer] });
    const item = { id: 'st', type: 'steps', steps: [tr('Jag heter Fleur.'), tr('Jag sjunger ofta.')] };
    const c = card(item);
    const step = () => [...c.el.querySelectorAll('.step')].at(-1);
    const say = (text) => {
      preferTyping(step());
      type(step().querySelector('input[type="text"]:not(:disabled), textarea:not(:disabled)'), text);
      c.btn('Controleer').click();
    };
    say('xyz qqq');
    say('Jag heter Fleur.');
    say('Jag sjunger ofta.');
    expect(c.done[0]).toMatchObject({ firstTry: false, revealed: false, share: 0.5 });
  });

  it('steps: a free writing step does not count in the partial points', () => {
    const item = { id: 'st', type: 'steps', steps: [
      { type: 'translate', prompt: 'x', answers: ['Jag heter Fleur.'] },
      { type: 'translate', prompt: 'x', answers: ['Jag sjunger ofta.'] },
      { type: 'free', prompt: 'Skriv.', model: 'Jag heter Fleur och jag sjunger ofta.' },
    ] };
    const c = card(item);
    const step = () => [...c.el.querySelectorAll('.step')].at(-1);
    const say = (text) => {
      preferTyping(step());
      type(step().querySelector('input[type="text"]:not(:disabled), textarea:not(:disabled)'), text);
      c.btn(c.btn('Controleer') ? 'Controleer' : 'Klaar').click();
    };
    say('xyz qqq');
    say('Jag heter Fleur.');
    say('Jag sjunger ofta.');
    say('Jag heter Fleur. Jag sjunger ofta hemma.');
    expect(c.done[0]).toMatchObject({ firstTry: false, share: 0.5 });
  });

  it('hint: does not count as right the first time', () => {
    const item = course[1].exercises.flatMap((e) => e.items).find((it) => it.type === 'translate');
    const c = card(item);
    c.btn('Hint').click();
    expect(c.el.querySelector('.hint-help').hidden).toBe(false);
    answer(item, c.el);
    c.btn('Controleer').click();
    expect(c.done[0]).toMatchObject({ firstTry: false, revealed: false });
  });

  it('test: one attempt, no hint, the right answer straight away', () => {
    const item = course[1].exercises.flatMap((e) => e.items).find((it) => it.type === 'translate');
    const c = card(item, { testMode: true });
    expect(c.btn('Hint')).toBeUndefined();
    preferTyping(c.el);
    c.el.querySelectorAll('input[type="text"], textarea').forEach((inp) => type(inp, 'fel'));
    c.btn('Controleer').click();
    expect(c.feedback().textContent).toContain('Niet goed');
    expect(c.done[0]).toMatchObject({ revealed: true });
  });

  it('Enter in a text field checks the answer; a number key picks an option', () => {
    const tr = course[1].exercises.flatMap((e) => e.items).find((it) => it.type === 'translate');
    let c = card(tr);
    answer(tr, c.el);
    c.el.querySelector('input[type="text"], textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(c.done.length).toBe(1);
    const mc = course[1].exercises.flatMap((e) => e.items).find((it) => it.type === 'mc');
    c = card(mc);
    const radios = [...c.el.querySelectorAll('input[type="radio"]')];
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: String(radios.findIndex((r) => r.value === String(mc.answer)) + 1), bubbles: true }));
    expect(c.done.length).toBe(1);
  });
});

describe('free writing keeps the text', () => {
  const chapter = course.find((c) => c.exercises?.some((e) => e.items?.at(-1)?.type === 'free'));
  const item = chapter.exercises.find((e) => e.items?.at(-1)?.type === 'free').items.at(-1);
  const open = () => RENDERERS.free(item, ctx(chapter)).el;

  it('after leaving the page, until it is emptied or the progress is cleared', async () => {
    const { resetProgress } = await import('../src/app/progress.js');
    expect(open().querySelector('textarea').value).toBe('');
    type(open().querySelector('textarea'), 'Hej, jag heter Bram.');
    const again = open();
    expect(again.querySelector('textarea').value).toBe('Hej, jag heter Bram.');
    expect(again.textContent).toContain('bewaard op dit apparaat');
    type(again.querySelector('textarea'), ' ');
    expect(open().querySelector('textarea').value).toBe('');
    type(open().querySelector('textarea'), 'Hej!');
    resetProgress();
    expect(open().querySelector('textarea').value).toBe('');
  });

  it('damaged storage does not stop the page', () => {
    localStorage.setItem(`${STORAGE_PREFIX}:texts:v1`, '[1');
    expect(open().querySelector('textarea').value).toBe('');
    localStorage.setItem(`${STORAGE_PREFIX}:texts:v1`, JSON.stringify({ [`${chapter.chapter}/${item.id}`]: 5 }));
    expect(open().querySelector('textarea').value).toBe('');
  });
});
