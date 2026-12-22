// Two devices with the same sync code, and the site without a connection.
import { test as base, expect } from '@playwright/test';
import { test, openQuestion, progressInStorage } from './fixtures.js';

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };

test.describe('synchronisation', () => {
  let row = null;
  test.use({
    // Same rules as worker/src/sync.js: a revision number, and 409 for an old one.
    external: async ({}, use) => use((route) => {
      const req = route.request();
      if (!req.url().startsWith('https://sync.example/')) return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (req.method() === 'GET') return route.fulfill({ json: row ? { ok: true, ...row } : { ok: true, rev: 0 }, headers });
      const body = req.postDataJSON();
      if (body.rev !== (row?.rev ?? 0)) return route.fulfill({ status: 409, json: { ok: false, ...row }, headers });
      row = { rev: body.rev + 1, data: body.data };
      return route.fulfill({ json: { ok: true, rev: row.rev }, headers });
    }),
  });

  test('progress of one device appears on the other through the link', async ({ context, page }) => {
    row = null;
    const { option, known } = await openQuestion(page);
    await option(known.right).check();
    await expect.poll(() => progressInStorage(page)).toBe(1);
    await page.goto('#/voortgang');
    await page.getByRole('button', { name: /synchroniseren aanzetten|aanzetten|code maken/i }).first().click();
    await expect.poll(() => row?.rev ?? 0).toBeGreaterThan(0);
    const code = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => /sync/.test(k) && /code/.test(k));
      return localStorage.getItem(key).replace(/"/g, '');
    });
    await page.evaluate(() => localStorage.clear()); // the same browser as a new device
    const other = await context.newPage();
    await page.close();
    await other.goto(`#/koppel/${code}`);
    await other.getByRole('button', { name: /koppel/i }).click();
    await expect.poll(() => progressInStorage(other)).toBe(1);
  });
});

base('works without a connection after the first visit', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'allow' });
  await context.route((url) => !url.href.startsWith(baseURL), (route) => route.abort());
  const page = await context.newPage();
  await page.goto('');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.goto('#/grammatica');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Grammatica/);
  await context.close();
});
