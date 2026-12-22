// Interaction test for the smoke test (scripts/smoke.mjs): answers one question per item type (in the first chapter
// where that type occurs) wrong and then right, and checks that the app marks it (feedback "bad" with a tip,
// then "good") and saves the progress. The right answers come from the YAML.
//
// Types: translate with word tiles, translate by typing, fill in (gap), multiple choice (mc) and find the mistake.
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';
import { expand } from '../src/core/check/normalize.js';

const plain = (s) => String(s ?? '').replace(/\*\*|\*|_/g, '').replace(/\s+/g, ' ').trim();
const first = (pattern) => expand(pattern)[0];

/** The chapters (from chapter 1) in order. */
function loadChapters(root) {
  const dir = path.join(root, 'content', 'chapters');
  const chapters = fs.readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((f) => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')))
    .filter((c) => c.chapter >= 1).sort((a, b) => a.chapter - b.chapter);
  return chapters;
}

/**
 * Per type: an exercise with suitable questions (without steps), and per question the text on the card and how to
 * answer it wrong and right. A round does not always show all questions: the test takes the first one that is there.
 */
export function cases(root) {
  const chapters = loadChapters(root);
  const kinds = [
    { kind: 'translate-tiles', ok: (it) => it.type === 'translate' && !/[[{]/.test(it.answers[0]) && it.answers[0].split(' ').length <= 6,
      make: (it) => ({ text: plain(it.prompt), right: first(it.answers[0]) }) },
    { kind: 'translate-typed', ok: (it) => it.type === 'translate',
      make: (it) => ({ text: plain(it.prompt), right: first(it.answers[0]), wrong: 'xyz' }) },
    { kind: 'gap', ok: (it) => it.type === 'gap' && it.gaps?.length === 1 && !it.gaps[0].options,
      make: (it) => ({ text: plain(it.text.split('___')[0]).replace(/\(.*$/, '').trim(), right: first(it.gaps[0].answers[0]), wrong: 'xyz' }) },
    { kind: 'mc', ok: (it) => it.type === 'mc' && typeof it.answer === 'number' && it.options.length >= 2,
      // Choose by text: the options can be shuffled.
      make: (it) => ({ text: plain(it.prompt), right: plain(it.options[it.answer]), wrong: plain(it.options[it.answer === 0 ? 1 : 0]) }) },
    { kind: 'findError', ok: (it) => it.type === 'findError' && Array.isArray(it.wrong),
      // The words are separate tiles on the card: search for the longest word.
      make: (it) => ({ text: [...plain(it.sentence).split(' ')].sort((a, b) => b.length - a.length)[0], right: first(it.answers[0]), wrong: it.wrong }) },
  ];
  const out = [];
  // Per type the first chapter and the first exercise with such questions.
  for (const k of kinds) {
    for (const ch of chapters) {
      const ex = ch.sections.flatMap((s) => s.exercises ?? []).find((e) => (e.items ?? []).some(k.ok));
      if (!ex) continue;
      out.push({ kind: k.kind, chapter: ch.chapter, ex, items: ex.items.filter(k.ok).map((it) => ({ it, ...k.make(it) })) });
      break;
    }
  }
  return out;
}

/** Plays all cases in `page`. Returns a list of problems. */
export async function interact(page, base, root) {
  page.setDefaultTimeout(5000);
  const list = cases(root);
  const problems = [];
  const fail = (c, msg) => problems.push(`[interaction ${c.kind}] H${c.chapter} ${c.ex.id} ${c.it?.id ?? ''}: ${msg}`);

  for (const c of list) {
    try {
      await play(c);
    } catch (e) {
      fail(c, e.message.split('\n')[0]);
    }
  }
  if (list.length < 5) problems.push(`[interaction] only ${list.length} of the 5 item types found`);
  return problems;

  async function play(c) {
    await page.goto(`${base}#/`);
    await page.evaluate(() => localStorage.clear());
    // Reload: the app keeps the progress in memory too.
    await page.goto(`${base}#/k/${c.chapter}/o/${c.ex.id}`);
    await page.reload();
    await page.waitForSelector('article.item', { timeout: 5000 });
    // The first card on the screen with one of these questions (it contains the text; shuffled or not).
    let card = null;
    for (const cand of c.items) {
      const l = page.locator(`article.item.type-${cand.it.type}`).filter({ hasText: cand.text }).first();
      if (await l.count()) { card = l; Object.assign(c, cand); break; }
    }
    if (!card) return fail(c, `no card found for the ${c.items.length} questions`);
    const feedback = card.locator('.feedback');
    const check = card.getByRole('button', { name: 'Controleer' });
    const expectFeedback = async (cls, what) => {
      try {
        await card.locator(`.feedback.${cls}`).waitFor({ timeout: 3000 });
      } catch {
        fail(c, `${what}: expected feedback "${cls}", got "${await feedback.getAttribute('class')}": ${(await feedback.textContent())?.slice(0, 80)}`);
        return false;
      }
      return true;
    };

    if (c.kind === 'translate-tiles') {
      const words = c.right.replace(/[.!?]$/, '').split(' ');
      // A tile: the word, possibly with punctuation; capitals do not count (tiles start with a small letter).
      const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[.,!?]$/, '');
      const tile = (w) => card.locator('.chips.bank .chip', { hasText: new RegExp(`^${esc(w)}[.,!?]?$`, 'i') }).first();
      // First wrong: the tiles in reverse order.
      for (const w of [...words].reverse()) await tile(w).click();
      await check.click();
      if (!(await expectFeedback('bad', 'reverse order'))) return;
      // Empty it: tap every tile in the sentence to put it back.
      while (await card.locator('.chips.line .chip').count()) await card.locator('.chips.line .chip').first().click();
      for (const w of words) await tile(w).click();
      await check.click();
      await expectFeedback('good', 'right order');
    } else if (c.kind === 'translate-typed' || c.kind === 'gap') {
      const switchBtn = card.locator('.input-switch', { hasText: 'Liever typen' });
      if (await switchBtn.count()) await switchBtn.click();
      const input = card.locator('input[type="text"], textarea').first();
      await input.fill(c.wrong);
      await check.click();
      if (!(await expectFeedback('bad', 'wrong answer'))) return;
      if (!(await feedback.textContent())?.trim()) fail(c, 'wrong answer without a tip');
      await input.fill(c.right);
      await check.click();
      await expectFeedback('good', 'right answer');
    } else if (c.kind === 'mc') {
      const option = (t) => card.locator('.option').filter({ has: page.getByText(t, { exact: true }) }).first();
      await option(c.wrong).click();
      if (!(await expectFeedback('bad', 'wrong choice'))) return;
      await option(c.right).click();
      await expectFeedback('good', 'right choice');
    } else if (c.kind === 'findError') {
      const chips = card.locator('.chips.find-error .chip');
      const ok = (await chips.count()) - 1 === c.wrong.at(-1) ? 0 : c.wrong.at(-1) + 1;
      await chips.nth(ok).click(); // a word that is correct
      if (!(await expectFeedback('bad', 'clicked a correct word'))) return;
      await chips.nth(c.wrong[0]).click();
      // Then correct it: with tiles or (after „Liever typen”) by typing.
      await card.locator('.correction:not([hidden])').waitFor({ timeout: 3000 });
      const fixSwitch = card.locator('.correction .input-switch', { hasText: 'Liever typen' });
      if (await fixSwitch.count()) await fixSwitch.click();
      const input = card.locator('.correction input[type="text"], .correction textarea').first();
      try { await input.waitFor({ timeout: 3000 }); } catch { return fail(c, 'no input for the correction after the wrong word'); }
      await input.fill(c.right);
      await check.click();
      await expectFeedback('good', 'corrected sentence');
    }

    // The progress is in localStorage, with the id of the question.
    if (c.it.id) {
      const saved = await page.evaluate((id) => Object.keys(localStorage).filter((k) => k.endsWith(':progress:v2')).some((k) => localStorage.getItem(k).includes(id)), c.it.id);
      if (!saved) fail(c, 'progress not saved');
    }
  }
}
