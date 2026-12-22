// Handouts to print: one grammar card per A4, for example to put on the wall.
// On screen a reduced preview; when printing only the sheets (see @media print).
// If the explanation is long, the font gets smaller until everything fits on one sheet.
import { h } from '../dom.js';
import { markdown, inline } from '../md.js';
import { crumbs, splitTheme } from '../shared.js';
import { chapterHue } from '../components/chapter.js';
import { course } from '../../app/content.js';

/** Font size (pt) of the explanation: start at MAX, smaller until it fits, never below MIN. */
const MAX_PT = 11.5;
const MIN_PT = 7;

const siteUrl = () => `${location.origin}${location.pathname}`.replace(/index\.html$/, '');

function sheet(ch, card) {
  const { name } = splitTheme(ch.theme);
  const body = h('div', { class: 'sheet-body', html: markdown(card.body) });
  return h('article', { class: 'sheet', style: chapterHue(ch) },
    h('div', { class: 'sheet-flag', 'aria-hidden': 'true' }),
    h('header', { class: 'sheet-head' },
      h('p', { class: 'sheet-eyebrow' }, `${ch.title} · ${name}`),
      h('h1', { class: 'sheet-title' }, card.title)),
    h('div', { class: 'sheet-rule' },
      h('span', { class: 'sheet-rule-label' }, 'Onthoud'),
      h('p', { html: inline(card.summary) })),
    body,
    h('footer', { class: 'sheet-foot' },
      h('span', {}, 'Svenska övningar'),
      h('span', {}, siteUrl()),
      h('span', {}, 'oefenstof CC BY-NC-SA 4.0')));
}

/**
 * Smaller font until the explanation fits in the columns (no extra column on the right, nothing cut off at the
 * bottom).
 */
export function fitSheet(el) {
  const body = el.querySelector('.sheet-body');
  if (!body) return;
  const fits = (pt) => {
    body.style.fontSize = `${pt}pt`;
    return body.scrollWidth <= body.clientWidth + 1 && body.scrollHeight <= body.clientHeight + 1;
  };
  // Largest font size (in steps of 0.25 pt) that fits: binary search, a few measurements.
  let lo = 0;
  let hi = (MAX_PT - MIN_PT) * 4; // number of steps down
  if (!fits(MAX_PT)) {
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (fits(MAX_PT - mid / 4)) hi = mid;
      else lo = mid + 1;
    }
  }
  el.classList.toggle('too-long', !fits(MAX_PT - lo / 4));
}

/** Preview on screen: the sheet (210 mm wide) scaled to the available width. */
function frame(el) {
  const box = h('div', { class: 'sheet-frame' }, el);
  const scale = () => {
    if (!box.isConnected) return;
    const s = Math.min(1, box.clientWidth / el.offsetWidth);
    el.style.transform = `scale(${s})`;
    box.style.height = `${el.offsetHeight * s}px`;
  };
  box.layout = () => {
    el.style.transform = '';
    fitSheet(el);
    scale();
  };
  box.rescale = scale;
  return box;
}

function printPage({ title, back, sheets, intro, signal }) {
  document.title = `${title} · afdrukken`;
  const frames = sheets.map(frame);
  const layout = () => frames.forEach((f) => f.layout());
  // Measure only when the page is in the document and the fonts have loaded.
  requestAnimationFrame(() => {
    layout();
    document.fonts?.ready.then(layout);
  });
  window.addEventListener('resize', () => frames.forEach((f) => f.rescale()), { signal });
  // No scale for printing; the preview again afterwards.
  window.addEventListener('beforeprint', () => frames.forEach((f) => { f.firstChild.style.transform = ''; f.style.height = ''; }), { signal });
  window.addEventListener('afterprint', () => frames.forEach((f) => f.rescale()), { signal });
  return h('div', { class: 'print-page' },
    h('div', { class: 'no-print' },
      crumbs(...back, { label: 'Afdrukken' }),
      h('header', { class: 'page-head' },
        h('h1', {}, title),
        h('p', { class: 'muted' }, intro),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn primary', onclick: () => window.print() }, 'Afdrukken'),
          h('a', { class: 'btn ghost', href: back[back.length - 1].href }, 'Terug')))),
    frames);
}

export function viewPrintCard(ch, card, { signal } = {}) {
  return printPage({
    title: card.title,
    intro: 'Een A4 met deze uitleg, om op te hangen of naast je te leggen. Kies bij het afdrukken A4, staand, zonder kop- en voetteksten van de browser.',
    back: [{ label: 'Start', href: '#/' }, { label: ch.title, href: `#/k/${ch.chapter}` }, { label: card.title, href: `#/k/${ch.chapter}/g/${card.id}` }],
    sheets: [sheet(ch, card)],
    signal,
  });
}

export function viewPrintChapter(ch, { signal } = {}) {
  return printPage({
    title: `Uitleg ${ch.title.toLowerCase()}`,
    intro: `Alle ${ch.grammar.length} uitlegkaarten van dit hoofdstuk, elk op een eigen A4. Kies bij het afdrukken A4, staand, zonder kop- en voetteksten van de browser.`,
    back: [{ label: 'Start', href: '#/' }, { label: ch.title, href: `#/k/${ch.chapter}` }],
    sheets: ch.grammar.map((card) => sheet(ch, card)),
    signal,
  });
}

/** Contents at the front of "print all": per chapter the cards with the sheet they are on. */
function contentsSheet(chapters) {
  let page = 1;
  const body = h('div', { class: 'sheet-body sheet-toc' }, chapters.map((ch) =>
    h('section', {},
      h('h2', {}, ch.title, h('span', { class: 'muted' }, ` · ${splitTheme(ch.theme).name}`)),
      h('ol', {}, ch.grammar.map((card) => h('li', {}, h('span', {}, card.title), h('span', { class: 'toc-page' }, `vel ${++page}`)))))));
  return h('article', { class: 'sheet' },
    h('div', { class: 'sheet-flag', 'aria-hidden': 'true' }),
    h('header', { class: 'sheet-head' },
      h('p', { class: 'sheet-eyebrow' }, 'Svenska övningar'),
      h('h1', { class: 'sheet-title' }, 'Alle uitleg')),
    body,
    h('footer', { class: 'sheet-foot' },
      h('span', {}, 'Svenska övningar'),
      h('span', {}, siteUrl()),
      h('span', {}, 'oefenstof CC BY-NC-SA 4.0')));
}

/** All explanation of all open chapters: a table of contents and then each card on its own A4. */
export function viewPrintAll({ signal } = {}) {
  const chapters = course.filter((c) => c.available && c.grammar.length);
  const n = chapters.reduce((sum, ch) => sum + ch.grammar.length, 0);
  return printPage({
    title: 'Alle uitleg',
    intro: `Alle ${n} uitlegkaarten van ${chapters.length} hoofdstukken, elk op een eigen A4, met vooraf een inhoud (${n + 1} vellen). Kies bij het afdrukken A4, staand, zonder kop- en voetteksten van de browser. Of kies „Opslaan als PDF”.`,
    back: [{ label: 'Start', href: '#/' }, { label: 'Grammatica', href: '#/grammatica' }],
    sheets: [contentsSheet(chapters), ...chapters.flatMap((ch) => ch.grammar.map((card) => sheet(ch, card)))],
    signal,
  });
}
