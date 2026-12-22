// Support via Ko-fi.
import { h } from '../dom.js';
import { course } from '../../app/content.js';
import { trackEvent } from '../../platform/analytics.js';
import { getPref, setPref } from '../../app/progress.js';
import { chapterDone } from '../../app/course-progress.js';

export const KOFI_URL = 'https://ko-fi.com/bvweerd';

/** A monthly contribution is only possible via the checkbox at Ko-fi (no link that ticks it in advance). */
export const MONTHLY_TEXT = 'Je kunt ook maandelijks bijdragen: vink bij Ko-fi „Make this monthly” aan. Zo\'n vaste bijdrage houdt de site beschikbaar.';

/**
 * Asks for support, below the result of the exercise that completes a chapter: the first time from 3 completed
 * chapters, once more from 10 if the request was skipped then. After "Nee, dank je" or a click on Ko-fi never
 * again. Not a dialog: a block below the buttons. Per device (prefs).
 * supportAsked: 0 = not yet, 1 = shown once, 2 = shown twice, 99 = answered.
 */
export function supportAsk(ch) {
  if (!chapterDone(ch)) return null;
  const asked = getPref('supportAsked', 0);
  const done = course.filter(chapterDone).length;
  if (!((asked === 0 && done >= 3) || (asked === 1 && done >= 10))) return null;
  setPref('supportAsked', asked + 1);
  trackEvent(`steun/getoond/${asked + 1}`, 'Steun: vraag getoond');
  const box = h('div', { class: 'support-ask' });
  const answered = (what) => {
    setPref('supportAsked', 99);
    trackEvent(`steun/${what}`, what === 'kofi' ? 'Steun: naar Ko-fi' : 'Steun: nee, dank je');
  };
  box.append(
    h('p', {}, h('strong', {}, `Al ${done} hoofdstukken af, knap!`), ' Deze site is gratis en zonder reclame. Wil je iets terugdoen? Een kleine bijdrage helpt om de site te onderhouden en uit te breiden.'),
    h('div', { class: 'actions' },
      h('a', { class: 'btn ghost', href: KOFI_URL, target: '_blank', rel: 'noopener', onclick: () => {
        answered('kofi');
        // Replace only after the click: a link that disappears from the page during the click does not open.
        setTimeout(() => box.replaceChildren(h('p', {}, 'Dank je wel! ❤')), 0);
      } }, 'Steun via Ko-fi ☕'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => {
        answered('nee');
        box.remove();
      } }, 'Nee, dank je')),
    h('p', { class: 'muted' }, MONTHLY_TEXT),
  );
  return box;
}
