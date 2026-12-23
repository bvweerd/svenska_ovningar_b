// Every kind of page: opens without errors, fits the screen, has no missing texts and passes axe.
import AxeBuilder from '@axe-core/playwright';
import { test, expect, chapter, hasExams } from './fixtures.js';

const PAGES = {
  start: '/', chapter: `/k/${chapter}`, mix: `/k/${chapter}/mix`, test: `/k/${chapter}/toets`, placement: `/k/${chapter}/instap`,
  flashcards: `/k/${chapter}/kaarten`, print: `/k/${chapter}/print`, grammar: '/grammatica', practice: '/oefenen', 'level test': '/niveautoets',
  'daily review': '/oefenen/herhaling', verbs: '/oefenen/werkwoorden', dictation: '/oefenen/luisteren', games: '/oefenen/spel',
  progress: '/voortgang', statistics: '/statistieken', badges: '/prestaties', settings: '/instellingen', listening: '/luisteren',
  about: '/over', method: '/verantwoording', 'unknown page': '/bestaat-niet',
  ...(hasExams ? { 'mock exams': '/oefenen/proefexamen', 'mock exam': '/oefenen/proefexamen/a', 'mock exam part': '/oefenen/proefexamen/a/lasa' } : {}),
};

for (const scheme of ['light', 'dark']) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} page`, async ({ page }) => {
        await page.goto(`#${path}`);
        await expect(page.getByRole('heading').first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'horizontal overflow').toBeLessThanOrEqual(0);
        expect(await page.getByRole('main').innerText()).not.toMatch(/\b(undefined|NaN|null)\b|\[object /);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
      });
    }
  });
}
