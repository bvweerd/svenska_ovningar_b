// Wrapper around one question: the "Controleer" button, feedback and help in increasing steps.
import { h, isTouch, scrollBehavior } from '../dom.js';
import { inline } from '../md.js';
import { RENDERERS } from './index.js';
import { speakButton } from '../components/speak.js';
import { spokenText, selfChecking, hintFor, isGradable } from '../../core/items/index.js';
import { reportButton } from '../components/report.js';

const GENERIC_WRONG = 'Nog niet goed.';

/**
 * @param item    the question
 * @param ctx     { testMode (one attempt, no help), dontKnow (with a button "Weet ik niet"), typed (see tiles.js), topic,
 *                  findTopic(topic) → {card, href}, ref?: { ch, ex, idx } (for error reports) }
 * @param onDone  callback({ firstTry, revealed, neutral, typed, share, fields, answered })
 */
export function itemCard(item, ctx, number, onDone, label) {
  const topic = item.topic ?? ctx.topic;
  let check = () => {};
  let arrowNav = false; // choice made with the arrow keys: do not check at once, wait for Enter
  // Renderers call auto() as soon as an answer is complete (choice made, last tile placed).
  // ready(): all tiles are placed; do not check automatically (you may still want to move some), but do get the
  // Controleer button ready.
  const r = RENDERERS[item.type](item, { ...ctx, topic, auto: () => {
    if (!arrowNav) return check();
    arrowNav = false;
    show('info', h('p', {}, 'Druk op Enter om je keuze na te kijken.'));
  }, ready: () => {
    if (!checkBtn.hidden) checkBtn.focus({ preventScroll: true });
  } });
  const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' });
  // The app does not check free writing (register: gradable: false): the button says "Klaar" (done), and you may
  // skip it with "Toon voorbeeld" (show example).
  const neutral = !isGradable(item);
  const checkBtn = h('button', { type: 'button', class: 'btn primary', hidden: selfChecking(item) }, neutral ? 'Klaar' : 'Controleer');
  const revealBtn = h('button', { type: 'button', class: 'btn ghost small', hidden: !neutral }, neutral ? 'Toon voorbeeld' : 'Toon antwoord');
  // Hint: the beginning of the answer (or a separate help text). If you use it, the question is not "right the
  // first time": it counts as right after help and comes back in the review. Not in a test.
  const hint = ctx.testMode ? null : hintFor(item);
  const hintBox = h('p', { class: 'hint-help', hidden: true, 'aria-live': 'polite' });
  const hintBtn = hint ? h('button', { type: 'button', class: 'btn ghost small hint-btn' }, 'Hint') : null;
  // Later: move the question to the end of the round (does not count). Useful if you cannot listen right now, or
  // want to do the rest first. Not in a test.
  const skipBtn = ctx.onSkip && !ctx.testMode
    ? h('button', { type: 'button', class: 'btn ghost small skip-btn', title: 'Deze vraag komt aan het eind van de ronde terug' },
        item.type === 'listen' ? 'Nu niet luisteren' : 'Later')
    : null;
  const dontKnowBtn = ctx.dontKnow ? h('button', { type: 'button', class: 'btn ghost small' }, 'Weet ik niet') : null;
  // Questions with the Controleer button keep a button row of the same height, also when the button
  // disappears afterwards: then the rest of the page does not shift.
  const actions = h('div', { class: selfChecking(item) ? 'actions' : 'actions keep' }, checkBtn, hintBtn, revealBtn, skipBtn, dontKnowBtn);
  // Tapping a button does not take the cursor out of the text field: on a phone the keyboard then stays open and
  // the screen does not shift.
  for (const b of [checkBtn, hintBtn]) {
    b?.addEventListener('mousedown', (e) => {
      if (document.activeElement?.matches?.('input[type="text"], textarea') && card.contains(document.activeElement)) e.preventDefault();
    });
  }
  const card = h('article', { class: `item type-${item.type}` },
    h('div', { class: 'item-head' },
      h('span', { class: 'item-no' }, String(number)),
      // The instruction (mixed rounds). On a phone at most two lines; tap for the full text.
      label ? h('span', { class: 'item-label', title: label, onclick: (e) => e.currentTarget.classList.toggle('open') }, label) : null,
      reportButton(item, ctx.ref, number, () => card)),
    r.el, hintBox, actions, feedback,
  );

  let attempts = 0;
  let hadError = false;
  // Question with several boxes (table, several gaps): which part was right on the first attempt? Counts
  // proportionally in the score of the exercise, so that one error in a table does not give 0%.
  let share;
  // Which boxes were right (true) or wrong on that first attempt? The end screen lists only the wrong ones.
  let firstFields;
  let finished = false;
  // Question in steps: the answer of a step was revealed, then continued. The question then counts as revealed.
  let stepRevealed = false;

  // answered: finished with a correct answer (even if a step was revealed earlier), not with "Toon antwoord".
  const finish = (revealed, answered = !revealed) => {
    finished = true;
    fieldWatcher.disconnect();
    // Was the cursor in a text field of this question (keyboard open)? Then the next field may take it over.
    const active = document.activeElement;
    const typed = !!active?.matches?.('input[type="text"], textarea') && card.contains(active);
    r.lock();
    checkBtn.hidden = true;
    revealBtn.hidden = true;
    if (hintBtn) hintBtn.hidden = true;
    if (skipBtn) skipBtn.hidden = true;
    if (dontKnowBtn) dontKnowBtn.hidden = true;
    card.classList.add(revealed ? 'is-revealed' : 'is-done');
    // Afterwards: listen to the correct sentence (if the browser can read aloud). Answered correctly with another
    // sentence than the example: the learner's sentence (issue #99).
    const say = (!revealed && r.said?.()) || spokenText(item);
    const btn = say ? speakButton(say, { label: 'Beluister de zin', className: 'after' }) : null;
    if (btn) feedback.append(h('p', { class: 'listen-after speech-extra' }, btn, h('span', { class: 'muted', lang: 'sv' }, say)));
    // The part that was right on the first attempt, even if you revealed the answer afterwards (as with a question
    // in steps): a table with two wrong boxes is "almost right", not completely wrong (issue #58).
    const part = r.share ? r.share() : share;
    onDone({ firstTry: !hadError && !revealed, revealed, neutral, typed, share: part, fields: r.share ? undefined : firstFields, answered });
  };

  // Question in steps: the rule and the button belong to the step in progress.
  const current = () => r.currentStep?.() ?? item;
  const rule = () => {
    const t = current().topic ?? topic;
    const found = t && ctx.findTopic?.(t);
    if (!found) return null;
    return h('p', { class: 'rule' },
      h('strong', {}, 'Regel: '), h('span', { html: inline(found.card.summary) }), ' ',
      h('a', { href: found.href }, 'Lees de uitleg →'),
    );
  };

  const explain = () => (item.explain ? h('p', { class: 'explain', html: inline(item.explain) }) : null);
  const finishNeutral = () => {
    show('info', h('p', {}, 'Vergelijk je tekst met het voorbeeldantwoord.'));
    finish(false);
  };

  const show = (cls, ...content) => {
    feedback.className = `feedback ${cls}`;
    feedback.replaceChildren(...content.filter(Boolean));
  };

  check = () => {
    if (finished) return;
    const res = r.check();

    // Free writing: no verdict, only the example to compare with.
    if (res.neutral) return finishNeutral();

    // Empty, or correct Swedish in another order than the instruction asks for: not an error, try again.
    if (res.empty || res.retry) {
      show('info', h('p', { html: inline(res.tip) }));
      return;
    }
    if (res.correct && res.advance) {
      attempts = 0;
      revealBtn.hidden = true;
      // Next step that checks itself (choosing): no button. Typing, tiles or a correction sentence: button.
      checkBtn.hidden = res.newStep ? selfChecking(current()) : false;
      show('good', h('p', {}, 'Goed! Nu de volgende stap.'));
      return;
    }
    if (res.correct) {
      show('good', h('p', {}, hadError ? 'Goed zo, nu klopt het!' : 'Goed!'), res.note ? h('p', { class: 'muted' }, res.note) : null,
        stepRevealed ? h('p', { class: 'muted' }, 'Je hebt het antwoord van een stap bekeken; deze vraag komt terug in de herhaling.') : null,
        explain());
      finish(stepRevealed, true);
      return;
    }

    if (attempts === 0 && !hadError) {
      share = res.share;
      firstFields = res.fields;
    }
    attempts++;
    hadError = true;
    if (ctx.testMode) {
      // Test: one attempt, no tips. The correct answer is shown at once.
      r.reveal();
      show('bad', h('p', {}, 'Niet goed. Het goede antwoord staat nu ingevuld.'));
      finish(true);
      return;
    }
    // Tips may contain *italic* and **bold** (as in the tasks); inline() escapes first.
    const tip = h('p', { html: inline(res.tip ?? GENERIC_WRONG) });
    // What now? For beginners it is not obvious that you correct the answer yourself.
    const next = h('p', { class: 'next-step' }, selfChecking(item) && !card.querySelector('input[type="text"]:not(:disabled)')
      ? 'Kies opnieuw, of bekijk het goede antwoord.'
      : 'Verbeter je antwoord en kijk opnieuw na, of bekijk het goede antwoord.');
    // First error with its own tip: only that tip. Without its own tip show the rule at once, otherwise the
    // learner learns nothing from the first attempt.
    if (attempts === 1 && res.tip) show('bad', tip, next);
    else show('bad', tip, rule(), next);
    // After the first error you may reveal the correct answer; trying again is also possible.
    revealBtn.hidden = false;
  };

  checkBtn.addEventListener('click', check);
  skipBtn?.addEventListener('click', () => ctx.onSkip(card));
  dontKnowBtn?.addEventListener('click', () => {
    if (finished) return;
    r.reveal();
    show('info', h('p', {}, 'Geen probleem. Dit is het goede antwoord.'));
    finish(true);
  });
  hintBtn?.addEventListener('click', () => {
    hadError = true;
    r.noteHelp?.();
    hintBtn.hidden = true;
    hintBox.replaceChildren(h('strong', {}, 'Hint: '), h('span', { html: inline(hint) }), ' ',
      h('span', { class: 'muted small' }, 'Met hint telt deze vraag als goed na hulp; hij komt in de herhaling terug.'));
    hintBox.hidden = false;
    card.querySelector('input[type="text"]:not(:disabled), textarea:not(:disabled)')?.focus({ preventScroll: true });
  });
  card.addEventListener('keydown', (e) => {
    if (e.key.startsWith('Arrow') && e.target.matches('input[type="radio"]')) {
      // The browser moves the choice (and sends change) directly after this key. If that does not happen, for
      // example at the last option, the flag must not block the next click.
      arrowNav = true;
      setTimeout(() => { arrowNav = false; }, 0);
      return;
    }
    if (e.key === 'Enter' && e.target.matches('input[type="text"], input[type="radio"], input[type="checkbox"]')) {
      e.preventDefault();
      // Several fields in one question: first go to the next empty field, only then check.
      if (e.target.matches('input[type="text"]') && e.target.value.trim()) {
        const fields = [...card.querySelectorAll('input[type="text"]:not(:disabled)')];
        const nextEmpty = fields.slice(fields.indexOf(e.target) + 1).find((f) => !f.value.trim());
        if (nextEmpty) {
          nextEmpty.focus();
          return;
        }
      }
      check();
      return;
    }
    // Number keys choose a multiple-choice option (not while typing).
    if (/^[1-9]$/.test(e.key) && item.type !== 'sort' && !e.target.matches('input[type="text"], textarea, select')) {
      const radios = [...card.querySelectorAll('input[type="radio"]:not(:disabled), input[type="checkbox"]:not(:disabled)')];
      const target = radios[Number(e.key) - 1];
      if (target) {
        e.preventDefault();
        target.focus();
        target.click();
      }
    }
  });

  // Phone keyboard: "Next" if another field follows in this question, otherwise "Done". Without this hint the key
  // jumps to the next field on the page without checking.
  const labelEnterKeys = () => {
    const fields = [...card.querySelectorAll('input[type="text"]')];
    fields.forEach((f, i) => f.setAttribute('enterkeyhint', i < fields.length - 1 ? 'next' : 'done'));
  };
  labelEnterKeys();
  const fieldWatcher = new MutationObserver(labelEnterKeys);
  fieldWatcher.observe(card, { childList: true, subtree: true });

  const firstField = () => card.querySelector(
    'input[type="text"]:not(:disabled), textarea:not(:disabled), select:not(:disabled), input[type="radio"]:not(:disabled), input[type="checkbox"]:not(:disabled), button.chip:not(:disabled), button.move:not(:disabled)',
  );
  /**
   * Puts the focus on the first element of this question that can be filled in.
   * @param keyboard  also focus a text field on a phone (keyboard open): only if the user was just typing or
   *                  tapped "Volgende vraag" themselves.
   */
  card.focusFirst = ({ scroll = true, keyboard = false } = {}) => {
    const el = firstField();
    // At the top of the screen (below the fixed bars, see scroll-margin-top), so that there is as much room as
    // possible below the question.
    if (scroll) card.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    // On a phone do not focus a text field otherwise: the keyboard would pop up and everything would shift.
    const touch = isTouch();
    if (touch && !keyboard && el?.matches('input[type="text"], textarea')) return;
    el?.focus({ preventScroll: true });
  };
  /** Does this question start with a text field? Put the cursor in it without scrolling (the keyboard stays open). */
  card.takeKeyboard = () => {
    const el = firstField();
    if (!el?.matches('input[type="text"], textarea')) return false;
    el.focus({ preventScroll: true });
    return true;
  };
  card.isFinished = () => finished;
  /** Button to continue yourself on a phone (if advancing automatically was cancelled), in the place of Controleer. */
  card.offerNext = (text, go) => {
    const btn = h('button', { type: 'button', class: 'btn ghost next-btn', onclick: go }, text);
    actions.append(btn);
  };
  revealBtn.addEventListener('click', () => {
    // Question in steps: reveal only this step; you do the next steps yourself.
    if (!neutral && r.revealStep) {
      stepRevealed = true;
      const stepRule = rule(); // the rule of the step you reveal, not of the next one
      if (r.revealStep()) {
        attempts = 0;
        revealBtn.hidden = true;
        checkBtn.hidden = selfChecking(current());
        show('info', h('p', {}, 'Dit is het goede antwoord van deze stap. Doe de volgende stap zelf.'), stepRule);
        return;
      }
      show('info', h('p', {}, 'Dit is het goede antwoord. Doe de oefening later nog eens om het te herhalen.'), stepRule, explain());
      finish(true);
      return;
    }
    r.reveal();
    if (neutral) return finishNeutral();
    show('info', h('p', {}, 'Dit is het goede antwoord. Doe de oefening later nog eens om het te herhalen.'), rule(), explain());
    finish(true);
  });

  return card;
}
