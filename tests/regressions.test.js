// @vitest-environment happy-dom
// Regression tests for faults found in the review of December 2026.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import './helpers/external-scripts.js';
import { pageBody } from './helpers/page-body.js';

vi.mock('../src/config.js', async (orig) => ({ ...(await orig()), SYNC_URL: 'https://worker.example/' }));

const body = pageBody();
let P;
let S;
const app = () => document.getElementById('app');
async function go(hash) {
  location.hash = `#${hash}`;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await new Promise((r) => setTimeout(r, 0));
  return app();
}

// The letter bar hides 150 ms after a field loses the focus: let that timer run while the page still exists.
afterAll(() => new Promise((r) => setTimeout(r, 200)));

beforeAll(async () => {
  document.body.innerHTML = body;
  localStorage.setItem('svensk-ovningar:analytics-opt-out', '1');
  window.scrollTo = () => {};
  globalThis.fetch = async () => { throw new Error('offline'); };
  P = await import('../src/app/progress.js');
  S = await import('../src/platform/sync.js');
  await import('../src/main.js');
});

beforeEach(() => {
  S.forgetCode();
  P.resetProgress();
});

describe('imported or synchronised progress', () => {
  const withLast = (href) => JSON.stringify({ v: 2, items: {}, ex: {}, last: { href, title: 'x', at: 1 } });

  it('never puts a foreign link behind "Verder waar je gebleven was"', async () => {
    // eslint-disable-next-line no-script-url
    for (const href of ['javascript:alert(1)', 'https://evil.example/', '//evil.example', 42]) {
      P.importProgress(withLast(href));
      expect(P.getLast()).toBeNull();
    }
    const el = await go('/');
    expect([...el.querySelectorAll('a')].filter((a) => /evil|javascript/.test(a.getAttribute('href')))).toEqual([]);
  });

  it('keeps a link to a page of this site', () => {
    P.importProgress(withLast('#/k/1'));
    expect(P.getLast().href).toBe('#/k/1');
  });
});

describe('sync code changed while a sync is running', () => {
  it('syncs the new code too and does not mix up the two revisions', async () => {
    const [a, b] = ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb'];
    const theirs = { ...P.progressSnapshot(), items: { '1/x/y': { s: 'good', at: 5, h: 'h' } } };
    let release;
    const gate = new Promise((r) => { release = r; });
    const calls = [];
    const fetchImpl = async (url, opts = {}) => {
      const code = new URL(url).pathname.split('/')[2];
      calls.push(`${opts.method ?? 'GET'} ${code[0]}`);
      if (code === a) await gate;
      if (opts.method === 'PUT') return Response.json({ ok: true, rev: 4 });
      return Response.json(code === a ? { ok: true, rev: 0 } : { ok: true, rev: 4, data: theirs });
    };
    S.setCode(a);
    const first = S.syncNow({ fetchImpl });
    S.setCode(b);
    const second = S.syncNow({ fetchImpl });
    release();
    await Promise.all([first, second]);
    expect(calls).toContain('GET b');
    expect(calls).not.toContain('PUT a'); // the old code is no longer in use
    expect(P.progressSnapshot().items['1/x/y']).toBeTruthy();
  });
});

describe('pages', () => {
  it('a damaged link code shows the explanation instead of a broken page', async () => {
    const el = await go('/koppel/%');
    expect(el.textContent).toContain('Deze link werkt niet');
  });

  it('Escape closes the mobile menu and returns the focus to the button that is still visible', async () => {
    await go('/');
    const toggle = document.querySelector('.menu-toggle');
    toggle.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('the help texts match what a question does: the answer is available after the first mistake', async () => {
    const texts = [(await go('/')).textContent, (await go('/over')).textContent].join(' ');
    expect(texts).not.toMatch(/drie pogingen/);
  });
});
