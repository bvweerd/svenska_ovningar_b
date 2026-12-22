// First use: a short card "Zo werkt het" (how it works) and, for those who really use the site, advice to install
// it as an app. Both on the home page, never as a dialog that blocks the page, and both can be dismissed.
import { h, isTouch, fill } from './dom.js';
import { getPref, setPref, hasProgress } from '../app/progress.js';
import { isStandalone, isIos, canPromptInstall, promptInstall, watchInstall } from '../platform/pwa.js';
import { syncConfigured } from '../platform/sync.js';
import { passwordButton } from './views/sync.js';

const DAY = 24 * 60 * 60 * 1000;
/** After "Niet nu" (not now) the advice comes back after this many days. */
export const SNOOZE_DAYS = 21;

/** Counts the visits (one each time the site opens). */
export function countVisit() {
  setPref('visits', (getPref('visits', 0) ?? 0) + 1);
}

/**
 * Which install advice (or none): 'prompt' (the browser can install by itself), 'ios' (steps for Safari),
 * 'android' (steps for the menu) or null.
 * Only on a phone or tablet, not in the app itself, and only once the site is really used: one question done or a
 * second visit.
 */
export function installAdvice({ standalone, touch, canPrompt, ios, used, visits, hint, now }) {
  if (standalone || !touch) return null;
  if (hint?.never || (hint?.until ?? 0) > now) return null;
  if (!used && visits < 2) return null;
  if (canPrompt) return 'prompt';
  if (ios) return 'ios';
  return 'android';
}

/** The card "Zo werkt het": until you dismiss it or have done your first question. */
export const showIntro = ({ introDone, used }) => !introDone && !used;

const touchDevice = isTouch;

/** Cards for the top of the home page (can be empty). */
export function homeNotices() {
  const used = hasProgress();
  return [introCard(used), installCard(used)].filter(Boolean);
}

function introCard(used) {
  if (!showIntro({ introDone: getPref('introDone', false), used })) return null;
  const card = h('section', { class: 'notice intro', 'aria-labelledby': 'intro-title' },
    closeButton('Uitleg sluiten', () => {
      setPref('introDone', true);
      card.remove();
    }),
    h('h2', { id: 'intro-title' }, 'Zo werkt het'),
    h('ul', {},
      h('li', {}, 'Kies hieronder een hoofdstuk en begin met de eerste oefening. Elke oefening wordt meteen nagekeken.'),
      h('li', {}, 'Fout? Dan krijg je een tip en probeer je het nog eens, of je bekijkt het goede antwoord.'),
      h('li', {}, 'Langere antwoorden typ je, of je tikt woordtegels aan. Dat kies je zelf bij de vraag.'),
      h('li', {}, 'Je voortgang blijft op dit apparaat bewaard; je hebt geen account nodig.'),
    ),
    comeBack(),
    h('p', {}, h('a', { href: '#/over' }, 'Meer uitleg in de handleiding →')),
  );
  return card;
}

/**
 * For those who practised before and now see an empty app (browser data cleared, new device): how to get your
 * progress back. This card appears exactly then, because the dismissal of "Zo werkt het" has been forgotten too.
 */
function comeBack() {
  const status = h('p', { class: 'muted', 'aria-live': 'polite' });
  const pw = passwordButton(status);
  return h('div', { class: 'come-back' },
    h('p', {}, 'Al eerder geoefend? ',
      syncConfigured() ? 'Koppel dit apparaat met je synccode, of importeer je voortgang, op de pagina ' : 'Importeer je voortgang op de pagina ',
      h('a', { href: '#/voortgang' }, 'Voortgang'), '.'),
    pw ? h('div', { class: 'actions' }, pw) : null,
    status);
}

function installCard(used) {
  const now = Date.now();
  const kind = () => installAdvice({
    standalone: isStandalone(),
    touch: touchDevice(),
    canPrompt: canPromptInstall(),
    ios: isIos(),
    used,
    visits: getPref('visits', 0),
    hint: getPref('installHint', null),
    now,
  });
  const card = h('section', { class: 'notice install', 'aria-labelledby': 'install-title' });
  const snooze = () => {
    setPref('installHint', { until: Date.now() + SNOOZE_DAYS * DAY });
    close();
  };
  const never = () => {
    setPref('installHint', { never: true });
    close();
  };
  let stop = () => {};
  const close = () => {
    stop();
    card.remove();
  };
  const draw = () => {
    const k = kind();
    if (!k) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const steps = {
      prompt: [h('p', {}, 'Zet de oefeningen als app op je beginscherm: ze openen dan met één tik, zonder adresbalk, en werken ook zonder internet.')],
      ios: [
        h('p', {}, 'Zet de oefeningen als app op je beginscherm. Ze werken dan ook zonder internet, en belangrijker: Safari kan je voortgang wissen als je de site een week niet gebruikt. In de app blijft hij bewaard.'),
        h('ol', {},
          h('li', {}, 'Tik onderin (of bovenin) op de deelknop: het vierkantje met de pijl omhoog.'),
          h('li', {}, 'Kies „Zet op beginscherm” (scroll zo nodig naar beneden).'),
          h('li', {}, 'Tik op „Voeg toe”.'),
        ),
        h('p', { class: 'muted' }, 'Al geoefend in Safari? Exporteer je voortgang eerst op de pagina Voortgang en importeer hem in de app.'),
      ],
      android: [
        h('p', {}, 'Zet de oefeningen als app op je beginscherm: ze openen dan met één tik en werken ook zonder internet.'),
        h('p', {}, 'Tik in je browser op het menu (⋮) en kies „App installeren” of „Toevoegen aan startscherm”.'),
      ],
    }[k];
    fill(card, 
      closeButton('Advies sluiten', snooze),
      h('h2', { id: 'install-title' }, 'Tip: gebruik de oefeningen als app'),
      ...steps,
      h('div', { class: 'actions' },
        k === 'prompt' ? h('button', { type: 'button', class: 'btn primary', onclick: async () => { if (await promptInstall()) never(); } }, 'Installeren') : null,
        h('button', { type: 'button', class: 'btn ghost', onclick: snooze }, 'Niet nu'),
        h('button', { type: 'button', class: 'link-btn', onclick: never }, 'Niet meer tonen'),
      ),
    );
  };
  draw();
  // Chrome reports only after loading that installing is possible: then the advice becomes a button.
  stop = watchInstall(() => (card.isConnected ? draw() : stop()));
  return card;
}

function closeButton(label, onclick) {
  return h('button', { type: 'button', class: 'icon-btn notice-close', 'aria-label': label, title: label, onclick }, '×');
}
