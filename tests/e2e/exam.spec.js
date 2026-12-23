// The mock exam in a real browser: hand in, go on after a reload, the time that runs out, and the result.
import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import * as yaml from 'js-yaml';
import { test, expect, root, hasExams } from './fixtures.js';

test.skip(!hasExams, 'this site has no mock exams');

const exam = hasExams ? yaml.load(fs.readFileSync(path.join(root, 'content', 'exams', 'a.yaml'), 'utf8')) : null;
const PART = (id) => `#/oefenen/proefexamen/a/${id}`;
const question = (page, id) => page.locator(`[data-id="${id}"]`);
const run = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith(':exam:v1')))));

async function noProblems(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'horizontal overflow').toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
}

test('from the practice page to a result with advice, and the answers are still there after a reload', async ({ page }) => {
  await page.goto('#/oefenen');
  await page.getByRole('link', { name: /Proefexamens/ }).click();
  await page.getByRole('link', { name: /Proefexamen A/ }).click();
  await page.getByRole('link', { name: 'Begin met Språk' }).click();
  await page.getByRole('button', { name: /Start met tijd/ }).click();
  const [first, second] = exam.parts.sprak[0].blocks[0].items;
  await question(page, first.id).getByRole('radio').nth(first.answer).check();
  await question(page, second.id).getByRole('radio').nth((second.answer + 1) % 4).check();
  await question(page, 's2-1').getByRole('textbox').fill('anställda');
  await expect(page.getByText('3 van 20 beantwoord')).toBeVisible();
  await expect(page.getByText('Goed antwoord')).toHaveCount(0);
  await noProblems(page);

  await page.reload();
  await expect(page.getByText('3 van 20 beantwoord')).toBeVisible();
  await expect(question(page, first.id).getByRole('radio').nth(first.answer)).toBeChecked();
  await expect(question(page, 's2-1').getByRole('textbox')).toHaveValue('anställda');

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Inleveren' }).first().click();
  await expect(page.getByRole('heading', { name: 'Uitslag: 2 van 20 punten' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(question(page, second.id).getByText('Niet goed.')).toBeVisible();
  await expect(page.getByText('Dit is geen officieel examen').first()).toBeVisible();
  await noProblems(page);
  await page.locator('.exam-advice a').first().click();
  await expect(page).toHaveURL(/#\/k\/\d+\/g\//);
  await page.goto('#/oefenen/proefexamen/a');
  await expect(page.getByText(/2 van 20 punten \(met tijd/)).toBeVisible();
});

test('when the time runs out the part is handed in', async ({ page }) => {
  await page.goto(PART('lasa'));
  await page.getByRole('button', { name: /Start met tijd/ }).click();
  await question(page, 'l1-1').getByRole('radio', { name: 'Fel' }).check();
  // Almost an hour later.
  await page.goto('#/oefenen');
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith(':exam:v1'));
    const all = JSON.parse(localStorage.getItem(key));
    all['a/lasa'].used = 60 * 60000 - 3000;
    localStorage.setItem(key, JSON.stringify(all));
  });
  await page.goto(PART('lasa'));
  await expect(page.getByRole('timer')).toContainText('Nog 0:0');
  await expect(page.getByText('De tijd is om. Je werk is vanzelf ingeleverd.')).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('heading', { name: 'Uitslag: 1 van 35 punten' })).toBeVisible();
  await noProblems(page);
});

test('listening without a voice shows the text; writing keeps the text and gets no score', async ({ page }) => {
  await page.goto(PART('hora'));
  await page.getByRole('button', { name: 'Zonder tijd oefenen' }).click();
  await expect(page.locator('.exam-audio')).toHaveCount(14);
  await noProblems(page);

  await page.goto(PART('skriva'));
  await page.getByRole('button', { name: 'Zonder tijd oefenen' }).click();
  await page.getByRole('textbox').fill('Jag köper helst begagnade kläder.');
  await expect(page.getByText('5 woorden', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox')).toHaveValue('Jag köper helst begagnade kläder.');
  await expect(page.getByText('Voorbeeldtekst', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Inleveren' }).first().click();
  await expect(page.getByText('Voorbeeldtekst', { exact: true })).toBeVisible();
  await page.getByRole('checkbox').first().check();
  await expect(page.getByText(/^1 van \d+ afgevinkt/)).toBeVisible();
  await noProblems(page);
  expect((await run(page))['a/skriva'].checks).toHaveLength(1);
});
