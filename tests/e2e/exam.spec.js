// The mock exam in a real browser: hand in, go on after a reload, the time that runs out, and the result.
import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import * as yaml from 'js-yaml';
import { test, expect, root, examId } from './fixtures.js';

const load = (file) => yaml.load(fs.readFileSync(path.join(root, 'content', 'exams', `${file}.yaml`), 'utf8'));
const exam = load(examId);
const part = (id) => load('format').levels.find((l) => l.id === exam.level).parts.find((p) => p.id === id);
const itemsOf = (id) => exam.parts[id].flatMap((s) => s.blocks.flatMap((b) => b.items));
const EXAM = `#/oefenen/proefexamen/${examId}`;
const PART = (id) => `${EXAM}/${id}`;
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
  await page.getByRole('link', { name: exam.title }).click();
  await page.getByRole('link', { name: 'Begin met Språk' }).click();
  await page.getByRole('button', { name: /Start met tijd/ }).click();
  const [first, second] = exam.parts.sprak[0].blocks[0].items;
  const gap = itemsOf('sprak').find((i) => i.type === 'gap');
  const word = gap.gaps[0].answers[0];
  await question(page, first.id).getByRole('radio').nth(first.answer).check();
  await question(page, second.id).getByRole('radio').nth((second.answer + 1) % 4).check();
  await question(page, gap.id).getByRole('textbox').fill(word);
  await expect(page.getByText('3 van 20 beantwoord')).toBeVisible();
  await expect(page.getByText('Goed antwoord')).toHaveCount(0);
  await noProblems(page);

  await page.reload();
  await expect(page.getByText('3 van 20 beantwoord')).toBeVisible();
  await expect(question(page, first.id).getByRole('radio').nth(first.answer)).toBeChecked();
  await expect(question(page, gap.id).getByRole('textbox')).toHaveValue(word);

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Inleveren' }).first().click();
  await expect(page.getByRole('heading', { name: 'Uitslag: 2 van 20 punten' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(question(page, second.id).getByText('Niet goed.')).toBeVisible();
  await expect(page.getByText('Dit is geen officieel examen').first()).toBeVisible();
  await noProblems(page);
  await page.locator('.exam-advice a').first().click();
  await expect(page).toHaveURL(/#\/k\/\d+\/g\//);
  await page.goto(EXAM);
  await expect(page.getByText(/2 van 20 punten \(met tijd/)).toBeVisible();
});

test('when the time runs out the part is handed in', async ({ page }) => {
  await page.goto(PART('lasa'));
  await page.getByRole('button', { name: /Start met tijd/ }).click();
  const first = itemsOf('lasa').find((i) => i.type === 'truefalse');
  await question(page, first.id).getByRole('radio', { name: first.answer ? 'Rätt' : 'Fel' }).check();
  // Just before the end.
  await page.goto('#/oefenen');
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
  await page.evaluate(([run, minutes]) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith(':exam:v1'));
    const all = JSON.parse(localStorage.getItem(key));
    all[run].used = minutes * 60000 - 3000;
    localStorage.setItem(key, JSON.stringify(all));
  }, [`${examId}/lasa`, part('lasa').minutes]);
  await page.goto(PART('lasa'));
  await expect(page.getByRole('timer')).toContainText('Nog 0:0');
  await expect(page.getByText('De tijd is om. Je werk is vanzelf ingeleverd.')).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('heading', { name: `Uitslag: 1 van ${part('lasa').points} punten` })).toBeVisible();
  await noProblems(page);
});

test('listening without a voice shows the text; writing keeps the text and gets no score', async ({ page }) => {
  await page.goto(PART('hora'));
  await page.getByRole('button', { name: 'Zonder tijd oefenen' }).click();
  await expect(page.locator('.exam-audio')).toHaveCount(exam.parts.hora.flatMap((x) => x.blocks).length);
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
  await expect(page.getByRole('heading', { name: 'Lees je tekst nog eens na' })).toBeVisible();
  await noProblems(page);
  expect((await run(page))[`${examId}/skriva`].words).toBe(5);
});
