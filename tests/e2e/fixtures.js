// Every test fails on a JavaScript error, a console error or a failed request, and never reaches the internet.
import fs from 'node:fs';
import path from 'node:path';
import { test as base, expect } from '@playwright/test';
import * as yaml from 'js-yaml';

export const root = process.cwd();
export { expect };

export const test = base.extend({
  /** Requests to other sites that a test allows and answers itself: a function (route) => … */
  external: [null, { option: true }],
  context: async ({ context, baseURL, external }, use) => {
    const problems = [];
    await context.route((url) => !url.href.startsWith(baseURL) && url.protocol.startsWith('http'), (route) => {
      if (external) return external(route);
      // The visitor counter is the only external request the site makes by itself.
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
    });
    context.on('page', (page) => {
      page.on('pageerror', (e) => problems.push(`${page.url()}: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error') problems.push(`${page.url()}: ${m.text()}`); });
      page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    });
    await use(context);
    expect(problems).toEqual([]);
  },
});

const dir = path.join(root, 'content', 'chapters');
const chapters = fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()
  .map((f) => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')));

/** The first real chapter of this site (1 or 13). */
export const chapter = chapters.find((c) => c.chapter >= 1).chapter;

/** The mock exam to test with: the first file of this site. */
export const examId = fs.readdirSync(path.join(root, 'content', 'exams')).sort()[0].replace('.yaml', '');

const plain = (s) => String(s).replace(/\*\*|\*|_/g, '').replace(/\s+/g, ' ').trim();
const usable = (it) => it.type === 'mc' && typeof it.answer === 'number' && it.options.length >= 2;

/** A multiple-choice exercise without a reading text, with its answers from the lesson content. */
const choice = chapters.filter((c) => c.chapter >= 1)
  .flatMap((c) => c.sections.flatMap((s) => (s.exercises ?? []).map((ex) => ({ chapter: c.chapter, ex }))))
  .filter(({ ex }) => !ex.text && ex.items?.length && ex.items.every(usable))
  .map(({ ex, ...rest }) => ({ ...rest, ex, items: ex.items.map((it) => ({
    text: plain(it.prompt), right: plain(it.options[it.answer]), wrong: plain(it.options[it.answer === 0 ? 1 : 0]) })) }))[0];

/** Opens the multiple-choice exercise; returns the first question on the page of which the answer is known. */
export async function openQuestion(page) {
  await page.goto(`#/k/${choice.chapter}/o/${choice.ex.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const known of choice.items) {
    const card = page.getByRole('article').filter({ hasText: known.text })
      .filter({ has: page.getByRole('radio', { name: known.right, exact: true }) }).first();
    if (await card.count()) return { card, known, option: (name) => card.getByRole('radio', { name, exact: true }) };
  }
  throw new Error('no known question on the page');
}

export const progressInStorage = (page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.endsWith(':progress:v2'));
  return key ? Object.keys(JSON.parse(localStorage.getItem(key)).items).length : 0;
});
