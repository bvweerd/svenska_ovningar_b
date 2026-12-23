// @vitest-environment happy-dom
// Every page of the site, drawn by the real app (main.js with router, menu and components), like
// the smoke test does in the browser: no error, a filled page, and a few interactions per page.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import './helpers/external-scripts.js';
import { pageBody } from './helpers/page-body.js';
import path from 'node:path';

const body = pageBody();

let course;
const chapterNumbers = () => fs.readdirSync(path.join(process.cwd(), 'content', 'chapters'))
  .map((f) => Number(f.match(/^(\d+)-/)?.[1])).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
const errors = [];
const app = () => document.getElementById('app');

/** Go to a page and wait until the router has drawn it. */
async function go(path) {
  location.hash = `#${path}`;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await new Promise((r) => setTimeout(r, 0));
  return app();
}

// The letter bar hides 150 ms after a field loses the focus: let that timer run while the page still exists.
afterAll(() => new Promise((r) => setTimeout(r, 200)));

beforeAll(async () => {
  document.body.innerHTML = body;
  // No GoatCounter in the test (then the app loads no external script).
  localStorage.setItem('svensk-ovningar:analytics-opt-out', '1');
  window.addEventListener('error', (e) => errors.push(String(e.message ?? e.error)));
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  ({ course } = await import('../src/app/content.js'));
  await import('../src/main.js');
});

afterEach(() => {
  expect(errors).toEqual([]);
});

const STATIC = ['/', '/over', '/verantwoording', '/voortgang', '/instellingen', '/koppel', '/koppel/abcd', '/luisteren', '/grammatica', '/herhalen',
  '/prestaties', '/statistieken', '/oefenen', '/oefenen/herhaling', '/oefenen/werkwoorden', '/oefenen/luisteren', '/oefenen/spel', '/niveautoets', '/bestaat-niet'];

describe('every page is drawn', () => {
  for (const path of STATIC) {
    it(path, async () => {
      const el = await go(path);
      expect(el.childElementCount).toBeGreaterThan(0);
      expect(el.textContent.trim().length).toBeGreaterThan(10);
    });
  }

  it('verantwoording loads the data and shows charts and tables', async () => {
    const el = await go('/verantwoording');
    for (let i = 0; i < 50 && !el.querySelector('.vw-fig'); i++) await new Promise((r) => setTimeout(r, 20));
    expect(el.querySelectorAll('.vw-fig').length).toBeGreaterThan(3);
    expect(el.querySelectorAll('.vw-table').length).toBeGreaterThan(3);
    expect(el.textContent).toContain('Soorten oefenen');
  });

  it('all games', async () => {
    const el = await go('/oefenen/spel');
    const games = [...el.querySelectorAll('a[href*="/spel/"]')].map((a) => a.getAttribute('href').slice(1));
    expect(games.length).toBeGreaterThan(0);
    for (const g of games) expect((await go(g)).childElementCount).toBeGreaterThan(0);
  });

  // course is only known after beforeAll; here we already read the chapter numbers from the content.
  for (const no of chapterNumbers()) {
    it(`chapter ${no} with all its parts, exercises and explanations`, async () => {
      const ch = course.find((c) => c.chapter === no);
      if (!ch?.available) return;
      const el = await go(`/k/${ch.chapter}`);
      expect(el.textContent).toContain(ch.title);
      for (const sub of ['mix', 'fouten', 'toets', 'instap', 'kaarten', 'print']) await go(`/k/${ch.chapter}/${sub}`);
      for (const ex of ch.exercises) {
        const page = await go(`/k/${ch.chapter}/o/${ex.id}`);
        expect(page.querySelector('article.item'), `${ch.chapter}/${ex.id}`).not.toBeNull();
      }
      for (const g of ch.grammar) {
        await go(`/k/${ch.chapter}/g/${g.id}`);
        await go(`/k/${ch.chapter}/g/${g.id}/print`);
      }
    }, 60000);
  }
});

describe('interactions on pages', () => {
  it('menu: open and close chapters', async () => {
    await go('/');
    const btn = document.querySelector('#menu .has-sub');
    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('switch the theme', async () => {
    const before = document.documentElement.dataset.theme;
    document.getElementById('theme').click();
    expect(document.documentElement.dataset.theme).not.toBe(before);
  });

  it('do an exercise until the end of the round', async () => {
    const ch = course.find((c) => c.available && c.chapter >= 1);
    const ex = ch.exercises.find((e) => e.items.length >= 3 && e.items.every((it) => it.type === 'mc'));
    const el = await go(`/k/${ch.chapter}/o/${ex.id}`);
    for (let i = 0; i < 30; i++) {
      const card = [...el.querySelectorAll('article.item')].find((c) => !c.classList.contains('is-done') && !c.classList.contains('is-revealed') && !c.dataset.tried);
      if (card) card.dataset.tried = '1';
      if (!card) break;
      // Try options until the question is right, like a learner.
      for (const radio of card.querySelectorAll('input[type="radio"]')) {
        if (card.classList.contains('is-done')) break;
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    expect(el.querySelectorAll('article.item.is-done').length).toBeGreaterThan(0);
    // The progress has been saved.
    expect(Object.keys(localStorage).some((k) => k.endsWith(':progress:v2'))).toBe(true);
  });

  it('settings: buttons and choices work without an error', async () => {
    const el = await go('/instellingen');
    for (const input of el.querySelectorAll('input[type="checkbox"], input[type="radio"]')) {
      input.click();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    for (const sel of el.querySelectorAll('select')) {
      sel.selectedIndex = sel.options.length - 1;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });

  it('progress: exporting gives a file', async () => {
    const el = await go('/voortgang');
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const exp = [...el.querySelectorAll('button')].find((b) => /export/i.test(b.textContent));
    exp?.click();
    if (exp) expect(URL.createObjectURL).toHaveBeenCalled();
  });
});
