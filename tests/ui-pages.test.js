// @vitest-environment happy-dom
// Pages with many buttons (cards, test, placement test, dictation, progress, statistics): the real app, and
// then click every button on the page a few times. Confirmation questions get "no", so nothing is
// erased. Also: the Å Ä Ö bar, the back button in the installed app and the install button.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import './helpers/external-scripts.js';
import { pageBody } from './helpers/page-body.js';

const body = pageBody();

let course;
const errors = [];
const app = () => document.getElementById('app');
const tick = () => new Promise((r) => setTimeout(r, 0));

async function go(hash) {
  location.hash = `#${hash}`;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await tick();
  return app();
}

/** Click all visible, usable buttons `rounds` times (no links: those leave the page). */
async function clickAll(root, rounds = 3) {
  for (let r = 0; r < rounds; r++) {
    for (const b of [...root.querySelectorAll('button:not([disabled])')]) {
      if (!b.isConnected || b.hidden || b.closest('[hidden]')) continue;
      b.click();
      await tick();
    }
  }
}

// The letter bar hides 150 ms after a field loses the focus: let that timer run while the page still exists.
afterAll(() => new Promise((r) => setTimeout(r, 200)));

beforeAll(async () => {
  document.body.innerHTML = body;
  localStorage.setItem('svensk-ovningar:analytics-opt-out', '1');
  window.addEventListener('error', (e) => errors.push(String(e.message ?? e.error)));
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  window.confirm = () => false;
  window.alert = () => {};
  ({ course } = await import('../src/app/content.js'));
  await import('../src/main.js');
});

afterEach(() => expect(errors).toEqual([]));

const first = () => course.find((c) => c.available && c.chapter >= 1);

describe('pages with buttons', () => {
  it('cards: choose, check, next', async () => {
    const el = await go(`/k/${first().chapter}/kaarten`);
    await clickAll(el, 6);
    expect(el.childElementCount).toBeGreaterThan(0);
  });

  it('cards: the app checks the choice', async () => {
    const el = await go(`/k/${first().chapter}/kaarten`);
    const opts = el.querySelectorAll('.flash-opt');
    expect(opts.length).toBe(4);
    opts[0].click();
    expect(el.querySelectorAll('.flash-opt.good').length).toBe(1);
    expect(el.querySelector('.flash-next')).not.toBeNull();
    el.querySelector('.flash-next').click();
    expect(el.querySelectorAll('.flash-opt.good').length).toBe(0);
  });

  it('test and placement test: answer everything until the result', async () => {
    for (const sub of ['toets', 'instap']) {
      const el = await go(`/k/${first().chapter}/${sub}`);
      for (let i = 0; i < 40; i++) {
        const card = [...el.querySelectorAll('article.item')].find((c) => !c.classList.contains('is-done') && !c.classList.contains('is-revealed'));
        if (!card) break;
        const radio = card.querySelector('input[type="radio"]:not(:disabled)');
        if (radio) {
          radio.checked = true;
          radio.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          card.querySelectorAll('input[type="text"], textarea').forEach((f) => { f.value = 'x'; f.dispatchEvent(new Event('input', { bubbles: true })); });
          card.querySelector('.chips.bank .chip')?.click();
          [...card.querySelectorAll('button')].find((b) => b.textContent === 'Controleer' && !b.hidden)?.click();
        }
        await tick();
        if (!card.classList.contains('is-done') && !card.classList.contains('is-revealed')) break;
      }
      await clickAll(el, 1);
    }
  });

  it('level test: from the start to the result, without a trace in the progress', async () => {
    const { progressSnapshot } = await import('../src/app/progress.js');
    const without = () => { const { levelTest, ...rest } = progressSnapshot(); return rest; };
    const before = without();
    const el = await go('/niveautoets');
    const press = (text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text && !b.hidden).click();
    press('Begin de toets');
    for (let i = 0; i < 4; i++) {
      press('Weet ik niet');
      expect(el.querySelector('article.item').classList.contains('is-revealed')).toBe(true);
      press(i < 3 ? 'Volgende vraag' : 'Naar de uitslag');
    }
    expect(el.querySelector('h1').textContent).toBe('Uitslag van de niveautoets');
    expect(el.textContent).toContain('geen officieel taalniveau');
    expect(without()).toEqual(before);
    expect((await go('/')).textContent).toContain('Uitslag van');
    // Start again halfway: the question "are you sure" gets "no" here, so the test stays where it was.
    await go('/niveautoets');
    press('Toets opnieuw doen');
    press('Weet ik niet');
    press('Volgende vraag');
    press('Opnieuw beginnen');
    expect(el.textContent).toContain('Vraag 2');
  });

  it('daily review, mix, mistakes, verbs and dictation', async () => {
    for (const p of ['/oefenen/herhaling', `/k/${first().chapter}/mix`, `/k/${first().chapter}/fouten`, '/herhalen', '/oefenen/werkwoorden', '/oefenen/luisteren']) {
      const el = await go(p);
      el.querySelectorAll('input[type="text"]').forEach((f) => { f.value = 'jag'; f.dispatchEvent(new Event('input', { bubbles: true })); });
      await clickAll(el, 2);
    }
  });

  it('progress, statistics, badges, listening and settings', async () => {
    for (const p of ['/voortgang', '/statistieken', '/prestaties', '/luisteren', '/instellingen', '/over', '/oefenen']) {
      const el = await go(p);
      await clickAll(el, 1);
    }
  });

  it('grammar card and print page', async () => {
    const ch = first();
    const el = await go(`/k/${ch.chapter}/g/${ch.grammar[0].id}`);
    await clickAll(el, 1);
    window.print = () => {};
    await clickAll(await go(`/k/${ch.chapter}/print`), 1);
  });
});

describe('Å Ä Ö bar', () => {
  it('puts a letter at the place of the cursor', async () => {
    const ex = first().exercises.find((e) => e.items.length <= 8 && e.items.every((it) => it.type === 'gap' && it.gaps.every((g) => !g.options)));
    const el = await go(`/k/${first().chapter}/o/${ex.id}`);
    const input = el.querySelector('input[type="text"]');
    input.value = 'hej';
    input.focus();
    input.setSelectionRange(1, 1);
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await tick();
    const btn = [...document.querySelectorAll('.charbar button')].find((b) => b.textContent === 'å');
    btn.click();
    expect(input.value).toBe('håej');
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0 }));
    btn.click(); // not once more after pointerdown
    expect(input.value).toBe('hååej');
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await tick();
  });
});

describe('installed app: back button', () => {
  it('links go through the stack, back to the parent page', async () => {
    const { initAppNav, navigate, parentOf } = await import('../src/ui/nav.js');
    await go('/');
    initAppNav();
    navigate(`#/k/${first().chapter}`);
    await tick();
    expect(location.hash).toBe(`#/k/${first().chapter}`);
    const link = app().querySelector('a[href*="/o/"]');
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    await tick();
    expect(location.hash).toContain('/o/');
    expect(parentOf(location.hash)).toBe(`/k/${first().chapter}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await tick();
    navigate('#/');
    await tick();
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
});

describe('install as an app', () => {
  it('the install request of the browser is kept and used', async () => {
    const pwa = await import('../src/platform/pwa.js');
    let asked = false;
    const ev = new Event('beforeinstallprompt');
    ev.prompt = async () => { asked = true; };
    ev.userChoice = Promise.resolve({ outcome: 'accepted' });
    const seen = [];
    pwa.watchInstall((can) => seen.push(can));
    window.dispatchEvent(ev);
    expect(pwa.canPromptInstall()).toBe(true);
    await pwa.promptInstall();
    expect(asked).toBe(true);
    expect(pwa.isStandalone()).toBe(false);
    expect(typeof pwa.isIos()).toBe('boolean');
    pwa.syncThemeColor();
    window.dispatchEvent(new Event('appinstalled'));
  });
});
