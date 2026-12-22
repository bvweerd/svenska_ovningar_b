// "Meld een fout" (report an error): a small form per question. The report goes to a Cloudflare Worker, which
// turns it into a GitHub issue (see worker/). Users do not need an account.
import { h, fill } from '../dom.js';
import { keyboardOpen } from './keyboard.js';
import { REPORT_URL, TURNSTILE_SITEKEY, REPORT_REPO } from '../../config.js';
import { trackEvent } from '../../platform/analytics.js';

export const reportConfigured = () => !!(REPORT_URL && TURNSTILE_SITEKEY);

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** What the user has filled in or chosen at this moment, as text as well as possible. */
export function currentAnswer(root) {
  const parts = [];
  root.querySelectorAll('.chips.line').forEach((line) => {
    const words = [...line.querySelectorAll('.chip')].map((c) => clean(c.textContent)).filter(Boolean);
    if (words.length) parts.push(words.join(' '));
  });
  const picked = root.querySelector('.chips.find-error .chip.selected');
  if (picked) parts.push(`aangeklikt woord: ${clean(picked.textContent)}`);
  root.querySelectorAll('input[type="text"], textarea').forEach((el) => {
    if (clean(el.value)) parts.push(clean(el.value));
  });
  root.querySelectorAll('select').forEach((el) => {
    const opt = el.selectedOptions?.[0];
    if (opt && opt.value !== '') parts.push(clean(opt.textContent));
  });
  root.querySelectorAll('input[type="radio"]:checked, input[type="checkbox"]:checked').forEach((el) => {
    const label = el.closest('label');
    parts.push(clean(label ? label.textContent : el.value));
  });
  return parts.join(' | ');
}

/** Data sent to the Worker. */
export function reportPayload({ item, ref, number, message, answer, token, page }) {
  return {
    repo: REPORT_REPO,
    shownNumber: Number.isInteger(number) ? number : null,
    message: String(message ?? '').trim(),
    answer: answer || '',
    page,
    chapter: ref?.ch ?? null,
    exercise: ref?.ex?.id ?? null,
    exerciseTitle: ref?.ex?.title ?? null,
    itemIndex: Number.isInteger(ref?.idx) ? ref.idx : null,
    itemId: item?.id !== undefined && item?.id !== null ? String(item.id) : null,
    itemType: item?.type ?? null,
    item: item ? JSON.stringify(item, null, 2) : null,
    token,
  };
}

// ---------- Turnstile ----------
let turnstileLoading = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  turnstileLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => {
      turnstileLoading = null;
      reject(new Error('Turnstile kon niet laden'));
    };
    document.head.append(s);
  });
  return turnstileLoading;
}

// ---------- Form ----------
let dialog = null;

/** general: general report (Over page), not about one question. */
function openDialog({ item = null, ref = null, number = null, card = null, general = false }) {
  if (dialog?.open) dialog.close(); // also cleans up the Turnstile widget (see the close event below)
  const answer = card ? currentAnswer(card) : '';
  let token = '';
  let widgetId = null;
  let waiting = false; // clicked Versturen before Turnstile was ready: send as soon as the token arrives

  const textarea = h('textarea', {
    class: 'answer-input', rows: 4, maxlength: 2000, required: true,
    placeholder: general
      ? 'Bijv.: „Verder waar je gebleven was wijst steeds naar dezelfde oefening”, of een idee.'
      : 'Bijv.: „Ook vem som is hier goed”, of: „De vertaling klopt niet”.',
  });
  const status = h('p', { class: 'report-status', 'aria-live': 'polite' });
  const send = h('button', { type: 'submit', class: 'btn primary' }, 'Versturen');
  const cancel = h('button', { type: 'button', class: 'btn ghost', onclick: () => dlg.close() }, 'Annuleren');
  const widget = h('div', { class: 'turnstile' });

  const form = h('form', { method: 'dialog', class: 'report-form' },
    h('h2', {}, general ? 'Feedback of een probleem melden' : 'Meld een fout'),
    h('p', { class: 'muted small' }, general
      ? 'Wat werkt er niet, wat is onduidelijk, of wat zou je graag zien? Beschrijf wat je deed en wat er gebeurde. Het adres van de pagina en je browser gaan mee.'
      : [ref ? `${ref.ex.title}, vraag ${number}. ` : `Vraag ${number}. `, 'De vraag en je antwoord worden automatisch meegestuurd.']),
    h('label', {}, h('span', {}, general ? 'Je melding' : 'Wat klopt er niet?'), textarea),
    answer ? h('p', { class: 'muted small' }, 'Jouw antwoord: ', h('span', { lang: 'sv' }, answer)) : null,
    widget,
    h('p', { class: 'muted small' }, 'Je melding wordt een openbaar issue op GitHub. Zet er geen persoonlijke gegevens in.'),
    status,
    h('div', { class: 'actions' }, send, cancel),
  );

  const setStatus = (cls, text) => {
    status.className = `report-status ${cls}`;
    status.textContent = text;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (textarea.value.trim().length < 3) {
      setStatus('bad', 'Schrijf kort wat er niet klopt.');
      textarea.focus();
      return;
    }
    if (!token) {
      waiting = true;
      send.disabled = true;
      setStatus('info', 'Even controleren of je geen robot bent…');
      return;
    }
    waiting = false;
    send.disabled = true;
    setStatus('info', 'Bezig met versturen…');
    try {
      const res = await fetch(REPORT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reportPayload({ item, ref, number, message: general ? `${textarea.value}\n\n(${navigator.userAgent})` : textarea.value, answer, token, page: location.href })),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || res.status);
      trackEvent('melding/verstuurd', 'Foutmelding');
      fill(form, 
        h('h2', {}, 'Bedankt!'),
        h('p', {}, 'Je melding is ontvangen. Ik kijk ernaar en pas de oefening aan als dat nodig is.'),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary', onclick: () => dlg.close() }, 'Sluiten')),
      );
      form.querySelector('.btn.primary').focus();
    } catch (err) {
      // The error code of the Worker (e.g. turnstile, github) helps to find the cause.
      setStatus('bad', `Versturen is niet gelukt (${err.message || 'netwerk'}). Probeer het later nog eens.`);
      send.disabled = false;
      token = '';
      if (widgetId !== null) window.turnstile?.reset(widgetId);
    }
  });

  const dlg = h('dialog', { class: 'report-dialog', 'aria-label': 'Meld een fout' }, form);
  dialog = dlg;
  dlg.addEventListener('close', () => {
    if (widgetId !== null) window.turnstile?.remove(widgetId);
    dlg.remove();
    if (dialog === dlg) dialog = null;
  });
  document.body.append(dlg);
  dlg.showModal();
  // With the on-screen keyboard open the dialog fits in the visible part, including its buttons.
  const vv = window.visualViewport;
  const fit = () => {
    if (!dlg.isConnected) return;
    if (keyboardOpen()) {
      dlg.style.margin = `${Math.round(vv.offsetTop + 8)}px auto auto`;
      dlg.style.maxHeight = `${Math.round(vv.height - 16)}px`;
      dlg.classList.add('kb');
      // The field you type in at the top of the dialog, so that the button bar at the bottom does not cover it.
      const f = document.activeElement;
      if (dlg.contains(f) && f.matches('textarea, input')) dlg.scrollTop += f.getBoundingClientRect().top - dlg.getBoundingClientRect().top - 40;
    } else {
      dlg.style.margin = '';
      dlg.style.maxHeight = '';
      dlg.classList.remove('kb');
    }
  };
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);
  dlg.addEventListener('close', () => {
    vv?.removeEventListener('resize', fit);
    vv?.removeEventListener('scroll', fit);
  });
  textarea.focus();

  loadTurnstile()
    .then((ts) => {
      if (!dlg.isConnected) return; // already closed
      widgetId = ts.render(widget, {
        sitekey: TURNSTILE_SITEKEY,
        language: 'nl',
        appearance: 'interaction-only',
        callback: (t) => {
          token = t;
          if (waiting) form.requestSubmit();
        },
        'expired-callback': () => { token = ''; },
        'error-callback': () => {
          token = '';
          waiting = false;
          send.disabled = false;
          setStatus('bad', 'De controle tegen spam lukte niet. Probeer het later nog eens.');
        },
      });
    })
    .catch(() => {
      waiting = false;
      send.disabled = false;
      setStatus('bad', 'De controle tegen spam kon niet laden. Staat er een blocker aan?');
    });
}

/** Button for a general report (Over page); null if reports are not configured. */
export function feedbackButton() {
  if (!reportConfigured()) return null;
  return h('button', { type: 'button', class: 'btn primary', onclick: () => openDialog({ general: true }) }, 'Feedback of probleem melden');
}

/** Small button for the head of a question; null if reports are not configured. */
export function reportButton(item, ref, number, getCard) {
  if (!reportConfigured()) return null;
  return h('button', {
    type: 'button',
    class: 'link-btn report-btn',
    title: 'Meld een fout in deze vraag',
    onclick: () => openDialog({ item, ref, number, card: getCard() }),
  }, 'Fout gezien?');
}
