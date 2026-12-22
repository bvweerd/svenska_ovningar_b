// The core tasks of a learner, from start to finish.
import fs from 'node:fs';
import { test, expect, chapter, openQuestion, progressInStorage } from './fixtures.js';

test('start on the home page and reach the first question', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: /^Begin met hoofdstuk/ }).click();
  await page.getByRole('link', { name: /^Begin: / }).click();
  await expect(page.getByRole('article').first()).toBeVisible();
});

test('a wrong answer gives feedback, the right one counts, and a reload keeps it', async ({ page }) => {
  const { card, known, option } = await openQuestion(page);
  await option(known.wrong).check();
  await expect(card.getByRole('button', { name: 'Toon antwoord' })).toBeVisible();
  await option(known.right).check();
  await expect(card.getByText(/^Goed/).first()).toBeVisible();
  await page.goto('');
  await page.reload();
  await expect(page.getByRole('link', { name: /Verder waar je gebleven was/i })).toBeVisible();
  expect(await progressInStorage(page)).toBe(1);
});

test('answer a question with the keyboard only', async ({ page }) => {
  const { card, known, option } = await openQuestion(page);
  await card.getByRole('radio').first().focus();
  for (let i = 0; i < 6 && !(await option(known.right).isChecked()); i++) await page.keyboard.press('ArrowDown');
  await expect(card.getByText('Druk op Enter om je keuze na te kijken.')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(card.getByText(/^Goed/).first()).toBeVisible();
});

test('a question with a mistake comes back in the practice pages', async ({ page }) => {
  const { card, known, option } = await openQuestion(page);
  await option(known.wrong).check();
  await option(known.right).check();
  await expect(card.getByText(/^Goed/).first()).toBeVisible();
  await page.goto('#/oefenen');
  await page.getByRole('link', { name: /Oefen je fouten/ }).click();
  await expect(page.getByRole('article').filter({ hasText: known.text }).first()).toBeVisible();
});

test('flashcards: the app checks the choice', async ({ page }) => {
  await page.goto(`#/k/${chapter}/kaarten`);
  await expect(page.getByText(/0 van \d+ woorden gekend/)).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.getByText(/^(Goed!|Het is: .+)$/)).toBeVisible();
});

test('export, erase and import the progress', async ({ page }) => {
  const { card, known, option } = await openQuestion(page);
  await option(known.right).check();
  await expect(card.getByText(/^Goed/).first()).toBeVisible();
  await page.goto('#/voortgang');
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporteren' }).click();
  const file = await (await waiting).path();
  expect(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).items)).toHaveLength(1);

  page.once('dialog', (d) => d.dismiss());
  await page.getByRole('button', { name: 'Voortgang wissen' }).click();
  expect(await progressInStorage(page)).toBe(1);
  page.once('dialog', (d) => { expect(d.message()).toContain('niet ongedaan'); return d.accept(); });
  await page.getByRole('button', { name: 'Voortgang wissen' }).click();
  await expect(page.getByText('Voortgang gewist.')).toBeVisible();

  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
  await expect(page.getByText('Importeren mislukt: Dit is geen geldig voortgangsbestand.')).toBeVisible();
  await input.setInputFiles(file);
  await expect(page.getByText('Voortgang geïmporteerd en samengevoegd.')).toBeVisible();
  expect(await progressInStorage(page)).toBe(1);
});

test('settings survive a reload', async ({ page }) => {
  await page.goto('#/instellingen');
  await page.getByRole('combobox', { name: 'Thema' }).selectOption({ label: 'Donker' });
  await page.getByRole('checkbox', { name: 'Vanzelf naar de volgende vraag' }).uncheck();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('checkbox', { name: 'Vanzelf naar de volgende vraag' })).not.toBeChecked();
});

test('damaged saved progress does not stop the site', async ({ page }) => {
  await openQuestion(page).then(({ option, known }) => option(known.right).check());
  await expect.poll(() => progressInStorage(page)).toBe(1);
  await page.evaluate(() => localStorage.setItem(Object.keys(localStorage).find((k) => k.endsWith(':progress:v2')), '{broken'));
  await page.reload();
  await expect(page.getByRole('article').first()).toBeVisible();
});

test('menu: open, go to a page, close with Escape', async ({ page, isMobile }) => {
  await page.goto('');
  const toggle = page.getByRole('button', { name: /menu/i });
  if (isMobile) await toggle.click();
  await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: 'Grammatica' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Grammatica/);
  if (!isMobile) return;
  await toggle.click();
  await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: 'Oefenen' }).focus();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
});
