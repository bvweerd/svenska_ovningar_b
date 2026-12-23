// Level test over all chapters: where do you start? The rules are in core/progress/level-test.js. One question at a
// time, because the next one depends on the answer; every answer is saved at once, so you can stop at any moment.
import { h, fill } from '../../dom.js';
import { SIBLING } from '../../../config.js';
import { autoNext, chapterByNo, crumbs, findTopic, plural, progressBar, splitTheme } from '../../shared.js';
import { itemCard } from '../../items/item-card.js';
import { chapterProgress, levelTest, levelQuestion, startLevelTest, answerLevelTest } from '../../../app/progress.js';
import { openChapters } from '../../../app/content.js';
import { trackEvent } from '../../../platform/analytics.js';

const VERDICTS = { strong: ['good', 'Sterk'], shaky: ['mid', 'Wankel'], notYet: ['', 'Nog niet'] };

const dateOf = (at) => new Date(at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
const nameOf = (ch) => `${ch.title.toLowerCase()}: ${splitTheme(ch.theme).name}`;

/** For the links to the test. → { status: 'new' | 'busy' | 'done', title, text, start (chapter to start with) } */
export function levelTestState() {
  const { run, last } = levelTest();
  const start = (last && last.start !== null && chapterByNo(last.start)) || null;
  if (run) return { status: 'busy', start, title: `Verder bij vraag ${run.answers.length + 1}`, text: 'Je antwoorden zijn bewaard.' };
  if (!last) return { status: 'new', start, title: 'Waar kun je het beste beginnen?', text: 'Vragen uit alle hoofdstukken, met een advies.' };
  return { status: 'done', start, title: start ? `Advies: begin bij ${start.title.toLowerCase()}` : 'Je kent (bijna) alle hoofdstukken', text: `Uitslag van ${dateOf(last.at)}` };
}

export function viewLevelTest({ signal }) {
  document.title = 'Niveautoets · Svenska övningar';
  const page = h('div', { class: 'level-test' });
  const begin = () => {
    startLevelTest();
    draw({ moved: true });
  };
  function draw({ moved = false, tapped = false } = {}) {
    const q = levelQuestion();
    const { last } = levelTest();
    fill(page, crumbs({ label: 'Start', href: '#/' }, { label: 'Niveautoets' }),
      q ? question(q, { signal, begin, next: (opts) => draw({ moved: true, ...opts }) }) : last ? result(last, begin) : intro(begin));
    if (!moved) return;
    const card = page.querySelector('article.item');
    card?.focusFirst({ keyboard: tapped });
    // Nothing focused (a text field on a phone, or the result): then the question or the heading, so that a screen
    // reader and the Tab key continue there.
    if (!page.contains(document.activeElement)) (card ?? page.querySelector('h1')).focus({ preventScroll: !!card });
    if (!card) window.scrollTo(0, 0);
  }
  draw();
  return page;
}

function intro(begin) {
  return [
    h('header', { class: 'page-head' },
      h('h1', { tabindex: -1 }, 'Niveautoets'),
      h('p', { class: 'lead' }, 'Ken je al wat Zweeds? Ontdek bij welk hoofdstuk je het beste kunt beginnen.')),
    h('ul', {},
      h('li', {}, 'Je krijgt vragen uit alle hoofdstukken, van makkelijk naar moeilijk. De toets stopt zodra het te moeilijk wordt.'),
      h('li', {}, 'Meestal ben je binnen een kwartier klaar, en veel eerder als je nog weinig Zweeds kent.'),
      h('li', {}, 'Je hebt één poging per vraag, zonder tips. Weet je het niet? Kies dan „Weet ik niet” en gok niet: zo klopt het advies beter.'),
      h('li', {}, 'Je kunt altijd stoppen en later verdergaan.'),
      h('li', {}, 'Er verandert niets aan je voortgang.')),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary', onclick: begin }, 'Begin de toets')),
  ];
}

function question({ key, question: { chapter, ex, idx, item }, number, step, steps }, { signal, begin, next }) {
  let timer = null;
  const go = (opts) => {
    clearTimeout(timer);
    next(opts);
  };
  signal?.addEventListener('abort', () => clearTimeout(timer));
  const card = itemCard(item, {
    topic: ex.topic, fixedOrder: !!ex.fixedOrder, testMode: true, dontKnow: true, typed: true,
    findTopic: (t) => findTopic(t, chapter), ref: { ch: chapter.chapter, ex, idx }, // ref: for "Fout gezien?"; nothing is recorded
  }, number, (r) => {
    answerLevelTest(key, r.firstTry);
    const { run, last } = levelTest();
    if (!run && last) trackEvent(`niveautoets/klaar/${last.start ?? 'alles'}`, 'Niveautoets');
    card.offerNext(run ? 'Volgende vraag' : 'Naar de uitslag', () => go({ tapped: true }));
    card.querySelector('.next-btn').focus({ preventScroll: true });
    // After a mistake the answer stays on screen until the learner goes on.
    if (r.firstTry && autoNext()) timer = setTimeout(go, 900);
  }, ex.instruction.replace(/\*\*|\*/g, ''));
  card.tabIndex = -1;
  card.setAttribute('aria-label', `Vraag ${number}`);
  const done = `${step} van ${steps} hoofdstukken bekeken`;
  return [
    h('h1', { class: 'small-title' }, 'Niveautoets'),
    h('div', { class: 'score' }, h('span', { 'aria-live': 'polite' }, `Vraag ${number} · ${done}`), progressBar(step, steps, done)),
    h('div', { class: 'items' }, card),
    h('p', { class: 'muted' }, 'De toets stopt eerder als het te moeilijk wordt. Je antwoorden worden bewaard: je kunt later verdergaan.'),
    h('p', { class: 'exercise-foot actions' },
      h('a', { class: 'btn ghost', href: '#/' }, '← Stoppen, later verder'),
      number > 1 ? h('button', { type: 'button', class: 'btn ghost', onclick: () => {
        if (confirm('Opnieuw beginnen? Je antwoorden in deze toets vervallen.')) {
          clearTimeout(timer);
          begin();
        }
      } }, 'Opnieuw beginnen') : null),
  ];
}

function result(last, begin) {
  const start = last.start === null ? null : chapterByNo(last.start);
  const chapters = openChapters();
  const of = (c) => last.chapters[c.chapter];
  const before = chapters.filter((c) => (!start || c.chapter < start.chapter) && of(c) && of(c).s !== 'strong');
  // The other site: for whoever knows everything here, or (B1–B2 site) for whoever knows nothing yet.
  const first = chapters[0];
  const other = first.chapter === 0 ? !start : start === first;
  const asked = Object.values(last.chapters).reduce((n, r) => n + r.total, 0);
  const stopped = chapters.some((c) => !of(c));
  return [
    h('header', { class: 'page-head' },
      h('h1', { tabindex: -1 }, 'Uitslag van de niveautoets'),
      h('p', { class: 'muted' }, `${dateOf(last.at)} · ${plural(asked, 'vraag', 'vragen')}`)),
    h('section', { class: 'notice level-advice' },
      h('h2', {}, start ? `Begin bij ${nameOf(start)}` : before.length ? 'Je kent bijna alle hoofdstukken' : 'Je kent de stof van alle hoofdstukken'),
      before.length ? h('p', {}, 'Herhaal ook: ', before.map((c, i) => [i ? ', ' : '', h('a', { href: `#/k/${c.chapter}` }, nameOf(c))]), '.') : null,
      other ? h('p', {}, SIBLING.home[0], h('a', { href: SIBLING.href }, SIBLING.home[1]), SIBLING.home[2]) : null,
      start ? h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: `#/k/${start.chapter}` }, `Naar ${start.title.toLowerCase()}`)) : null),
    h('p', {}, 'Dit is een indicatie op basis van hooguit drie vragen per hoofdstuk, geen officieel taalniveau. Twijfel je? Kijk dan ook even in het hoofdstuk ervoor.'),
    h('h2', {}, 'Per hoofdstuk'),
    stopped ? h('p', { class: 'muted' }, 'De toets stopte toen twee hoofdstukken na elkaar nog niet lukten. De hoofdstukken daarna zijn niet gevraagd.') : null,
    h('ul', { class: 'exercise-list level-list' }, chapters.map((c) => {
      const r = of(c);
      const [cls, label] = VERDICTS[r?.s] ?? VERDICTS.notYet;
      return h('li', {}, h('a', { href: `#/k/${c.chapter}` },
        h('span', { class: 'ex-title' }, `${c.chapter} · ${splitTheme(c.theme).name}`),
        h('span', { class: 'ex-meta' }, r ? `${r.good} van ${plural(r.total, 'vraag', 'vragen')} goed` : 'Niet gevraagd'),
        h('span', { class: `badge ${cls}` }, label)));
    })),
    skipAdvice(chapters.filter((c) => of(c)?.s === 'strong' && chapterProgress(c).itemsDone === 0)),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn ghost', onclick: begin }, 'Toets opnieuw doen'),
      h('a', { class: 'btn ghost', href: '#/' }, 'Naar de start')),
    h('p', { class: 'muted' }, 'De volgende keer krijg je zoveel mogelijk andere vragen. Deze uitslag blijft staan tot je de toets opnieuw hebt afgerond.'),
  ];
}

/** Marking what you know is a choice, and needs more questions: the placement test of that chapter. */
function skipAdvice(strong) {
  if (!strong.length) return null;
  return h('p', {}, 'Er is niets aan je voortgang veranderd. Wil je dat de oefeningen van een hoofdstuk dat je al kent als afgerond tellen? Doe dan de instaptoets van ',
    strong.map((c, i) => [i ? ', ' : '', h('a', { href: `#/k/${c.chapter}/instap` }, c.title.toLowerCase())]), '.');
}
