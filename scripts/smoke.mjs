// Smoke test in a real browser: opens every page of the built site (npm run build) at
// phone size (Pixel 7), light and dark, and fails on JavaScript errors or when a page
// is wider than the screen (horizontal scrolling).
//
// Then the interaction test (scripts/interact.mjs): answer one question per item type wrong and right.
//
// Usage: npm run build && npm run smoke            (all exercises of all chapters)
//        npm run smoke -- --quick                  (only the first chapter)
// The browser itself: npx playwright install chromium. Without that browser this script fails.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';
import { preview } from 'vite';

import { root } from './sibling.mjs';
import { interact } from './interact.mjs';

if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  console.error('Run npm run build first.');
  process.exit(1);
}

const quick = process.argv.includes('--quick');
const server = await preview({ root, preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const problems = [];
let visited = 0;

async function session(scheme, visit) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], colorScheme: scheme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`[${scheme}] ${page.url()}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/goatcounter|Failed to load resource|net::/i.test(m.text())) problems.push(`[${scheme}] ${page.url()}: ${m.text()}`);
  });
  const go = async (hash) => {
    await page.goto(`${base}#${hash}`, { timeout: 10000 });
    // The router draws synchronously on hashchange: wait until #app is filled, and one frame more.
    await page.waitForFunction(() => document.getElementById('app')?.childElementCount > 0, null, { timeout: 5000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    visited++;
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 1) problems.push(`[${scheme}] #${hash}: ${wide}px wider than the screen`);
  };
  await visit(page, go);
  await ctx.close();
}

const PAGES = ['/', '/over', '/verantwoording', '/luisteren', '/grammatica', '/herhalen', '/prestaties', '/statistieken', '/oefenen', '/oefenen/herhaling', '/oefenen/werkwoorden',
  '/oefenen/luisteren', '/oefenen/spel', '/niveautoets', '/koppel/abcd', '/bestaat-niet'];

for (const scheme of ['light', 'dark']) {
  await session(scheme, async (page, go) => {
    for (const p of PAGES) await go(p);
    for (const g of await page.goto(`${base}#/oefenen/spel`).then(() => page.$$eval('a[href*="/spel/"]', (as) => as.map((a) => a.getAttribute('href').slice(1))))) await go(g);
    // The mock exams, if this site has them: the overview, and every part before the start.
    if (fs.existsSync(path.join(root, 'content', 'exams'))) {
      await go('/oefenen/proefexamen');
      for (const exam of await page.$$eval('a[href*="/proefexamen/"]', (as) => as.map((a) => a.getAttribute('href').slice(1)))) {
        await go(exam);
        for (const part of await page.$$eval('.exam-parts a', (as) => as.map((a) => a.getAttribute('href').slice(1)))) await go(part);
      }
    }
    await go('/');
    const chapters = await page.$$eval('a[href^="#/k/"]', (as) => [...new Set(as.map((a) => a.getAttribute('href').slice(1)))]);
    for (const ch of quick ? chapters.slice(0, 1) : chapters) {
      await go(ch);
      const links = await page.$$eval('a[href*="/o/"], a[href*="/g/"]', (as) => [...new Set(as.map((a) => a.getAttribute('href').slice(1)))]);
      for (const sub of ['/mix', '/fouten', '/toets', '/instap', '/kaarten', '/print']) await go(ch + sub);
      // All exercises and explanations in light; in dark only the first chapter.
      if (scheme === 'light' || ch === chapters[0]) for (const l of links) await go(l);
    }
  });
}

await session('light', async (page) => {
  problems.push(...(await interact(page, base, root)));
});

await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.log(`${visited} pages visited, ${problems.length} problems.`);
for (const p of problems.slice(0, 50)) console.log(`- ${p}`);
process.exit(problems.length ? 1 : 0);
