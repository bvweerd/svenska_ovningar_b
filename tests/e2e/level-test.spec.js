// The level test over all chapters, in a real browser: with the pages, the storage and a reload.
import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import * as yaml from 'js-yaml';
import { test, expect, root, openQuestion } from './fixtures.js';
import { expand } from '../../src/core/check/normalize.js';

const dir = path.join(root, 'content', 'chapters');
const chapters = fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort().map((f) => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')));
const first = chapters[0].chapter;
const plain = (s) => String(s).replace(/\*\*|\*|_/g, '').replace(/\s+/g, ' ').trim();

const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith(':progress:v2')))));
const question = (page, n) => page.getByRole('article', { name: `Vraag ${n}`, exact: true });
const start = async (page) => {
  await page.goto('#/niveautoets');
  await page.getByRole('button', { name: 'Begin de toets' }).click();
  await expect(question(page, 1)).toBeVisible();
};
const dontKnow = async (page, n) => {
  await question(page, n).getByRole('button', { name: 'Weet ik niet' }).click();
  await page.getByRole('button', { name: /^(Volgende vraag|Naar de uitslag)$/ }).click();
};

/** Answers the current question right, with the answer from the lesson content. */
async function answerRight(page, n) {
  const [ch, exId, id] = (await stored(page)).levelTest.run.now.split('/');
  const ex = chapters.find((c) => c.chapter === Number(ch)).sections.flatMap((s) => s.exercises ?? []).find((e) => e.id === exId);
  const item = ex.items.find((it) => String(it.id) === id);
  const card = question(page, n);
  if (item.type === 'mc') {
    await card.getByRole('radio', { name: plain(item.options[item.answer]), exact: true }).check();
  } else if (item.gaps?.[0].options) {
    await card.getByRole('combobox').selectOption(item.gaps[0].answers[0]);
  } else {
    await card.getByRole('textbox').fill(expand((item.gaps?.[0] ?? item).answers[0])[0]);
    await card.getByRole('textbox').press('Enter');
  }
  await expect(card.getByText(/^Goed!/)).toBeVisible();
}

async function healthy(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
}

test('level test: found on the start page, stops early, and gives an advice', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: /Doe de niveautoets/ }).click();
  await page.getByRole('button', { name: 'Begin de toets' }).click();
  await healthy(page);
  for (let n = 1; n <= 4; n++) await dontKnow(page, n);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Uitslag van de niveautoets');
  await expect(page.getByText(/geen officieel taalniveau/)).toBeVisible();
  await expect(page.getByText('Niet gevraagd', { exact: true })).toHaveCount(chapters.length - 2);
  await healthy(page);
  await page.getByRole('link', { name: `Naar hoofdstuk ${first}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/k/${first}$`));
  await page.goto('#/');
  await expect(page.getByRole('link', { name: new RegExp(`Niveautoets.*begin bij hoofdstuk ${first}.*Uitslag van \\d+ \\w+ \\d{4}`, 's') })).toBeVisible();
});

test('level test: continue after a reload with the same question', async ({ page }) => {
  await start(page);
  await answerRight(page, 1);
  await expect(question(page, 2)).toBeVisible();
  await dontKnow(page, 2);
  await expect(question(page, 3)).toBeVisible();
  const before = (await stored(page)).levelTest;
  await page.goto('#/');
  await page.reload();
  await page.getByRole('link', { name: /Verder bij vraag 3/ }).click();
  await expect(question(page, 3)).toBeVisible();
  expect((await stored(page)).levelTest).toEqual(before);
  expect(before.run.answers.map((a) => a.ok)).toEqual([true, false]);
});

test('level test: does not alter the progress, and a retake asks other questions', async ({ page }) => {
  const { known, option } = await openQuestion(page);
  await option(known.right).check();
  await expect.poll(async () => Object.keys((await stored(page)).items).length).toBe(1);
  const without = async () => { const { levelTest, ...rest } = await stored(page); return rest; };
  const before = await without();
  await start(page);
  for (let n = 1; n <= 4; n++) await dontKnow(page, n);
  await expect(page.getByRole('heading', { name: 'Uitslag van de niveautoets' })).toBeVisible();
  expect(await without()).toEqual(before);

  const { last } = (await stored(page)).levelTest;
  await page.getByRole('button', { name: 'Toets opnieuw doen' }).click();
  await expect(question(page, 1)).toBeVisible();
  const again = (await stored(page)).levelTest;
  expect(again.last).toEqual(last);
  expect(last.seen).not.toContain(again.run.now);
  // The returning learner finds the test on the start page too.
  await page.goto('#/');
  await expect(page.getByRole('link', { name: /Niveautoets.*Verder bij vraag 1/s })).toBeVisible();
});

test('level test: with the keyboard only', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has no Tab key');
  await start(page);
  for (let n = 1; n <= 4; n++) {
    const button = question(page, n).getByRole('button', { name: 'Weet ik niet' });
    for (let i = 0; i < 8 && !(await button.evaluate((b) => b === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: n < 4 ? 'Volgende vraag' : 'Naar de uitslag' })).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('level test: everything right skips ahead to the end', async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  // The first three chapters two questions each, after that one.
  const total = chapters.length + 3;
  for (let n = 1; n <= total; n++) {
    await answerRight(page, n);
    await page.getByRole('button', { name: n < total ? 'Volgende vraag' : 'Naar de uitslag' }).click({ timeout: 2000 }).catch(() => {}); // or it went on by itself
  }
  await expect(page.getByRole('heading', { name: 'Je kent de stof van alle hoofdstukken' })).toBeVisible();
  await expect(page.getByText('Sterk', { exact: true })).toHaveCount(chapters.length);
  await healthy(page);
});
