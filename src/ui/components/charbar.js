// Å Ä Ö buttons for typing.
import { h, isTouch } from '../dom.js';
import { getPref } from '../../app/progress.js';
import { keyboardOpen, fitField } from './keyboard.js';

// On or off on the Instellingen page (per device, on by default). Off: the class no-charbar hides the bar.
export const charBarOn = () => getPref('charBar', true) !== false;
export const applyCharBar = () => document.documentElement.classList.toggle('no-charbar', !charBarOn());

export function charBar() {
  applyCharBar();
  const bar = h('div', { class: 'charbar', hidden: true, role: 'toolbar', 'aria-label': 'Zweedse letters' });
  let target = null;
  // With the mouse the letter is inserted on press (not on release): fast typists then get the letters in the
  // right order. Touch and keyboard go through click.
  let pressed = false;
  for (const c of ['å', 'ä', 'ö', 'Å', 'Ä', 'Ö']) {
    const insert = () => {
      if (!target) return;
      const s = target.selectionStart ?? target.value.length;
      const e = target.selectionEnd ?? s;
      target.value = target.value.slice(0, s) + c + target.value.slice(e);
      target.setSelectionRange(s + 1, s + 1);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.focus();
    };
    bar.append(h('button', {
      class: c === c.toUpperCase() ? 'upper' : null,
      type: 'button',
      onmousedown: (e) => e.preventDefault(),
      onpointerdown: (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        e.preventDefault();
        pressed = true;
        insert();
      },
      onclick: () => {
        if (pressed) {
          pressed = false;
          return;
        }
        insert();
      },
    }, c));
  }
  // Computer (no on-screen keyboard): the bar sits in the button row of the question, next to "Controleer" (in the
  // page, not floating), so that the question does not get longer and nothing shifts. Outside a question it sits
  // below the field.
  // Touchscreen: a bar only while the on-screen keyboard is open, fixed directly above it, over the full width and
  // with capitals. While the keyboard is still sliding up (and the browser itself scrolls to the field) the bar
  // stays invisible. Once everything is still, it is positioned in one go, the page scrolls once if needed so that
  // the question is in view and the field is above the bar, and only then the bar appears.
  const coarse = isTouch;
  let settleTimer = null;
  const placeAbove = () => {
    const vv = window.visualViewport;
    bar.style.top = `${Math.round(vv.offsetTop + vv.height - bar.offsetHeight - 6)}px`;
  };
  const undock = () => {
    bar.classList.remove('docked', 'show');
    bar.style.top = '';
  };
  const settled = () => {
    if (bar.hidden || !coarse()) return;
    if (!keyboardOpen()) {
      undock();
      bar.classList.add('away');
      return;
    }
    bar.classList.remove('away');
    bar.classList.add('docked'); // still invisible (without .show), but measurable
    placeAbove();
    // The question at the top of the view, the field above the bar (see keyboard.js).
    fitField(target);
    placeAbove();
    requestAnimationFrame(() => bar.classList.add('show'));
  };
  // Wait until the keyboard is still (no more resize events): only then position and show.
  const settleSoon = (hideFirst) => {
    if (hideFirst) bar.classList.remove('show');
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settled, 220);
  };
  window.visualViewport?.addEventListener('resize', () => {
    if (!bar.hidden && coarse()) settleSoon(true);
  });
  // iOS moves the visible part when scrolling with the keyboard open: the bar moves along.
  window.visualViewport?.addEventListener('scroll', () => {
    if (bar.classList.contains('show')) placeAbove();
  });
  document.addEventListener('focusin', (e) => {
    if (!e.target.matches('input[type="text"], textarea')) return;
    // In a dialog (such as "Fout gezien?") you type Dutch: no letter bar, and an open bar goes away.
    if (e.target.closest('dialog')) {
      clearTimeout(settleTimer);
      undock();
      bar.hidden = true;
      return;
    }
    target = e.target;
    const actions = target.closest('.item')?.querySelector(':scope > .actions');
    if (actions) {
      if (bar.parentElement !== actions) actions.append(bar);
    } else {
      // Below the whole sentence or the sentence field; for a table below the whole table (a cell is too narrow).
      const anchor = target.closest('.table-wrap') ?? target.closest('.sentence-input, .gap-text') ?? target;
      if (bar.previousElementSibling !== anchor) anchor.after(bar);
    }
    bar.hidden = false;
    if (!coarse()) return;
    // Another field while the keyboard is already open: the bar stays. Otherwise: wait for the keyboard.
    if (bar.classList.contains('show') && keyboardOpen()) settleSoon(false);
    else {
      undock();
      bar.classList.add('away');
      settleSoon(true);
    }
  });
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!document.activeElement?.matches('input[type="text"], textarea')) {
        bar.hidden = true;
        clearTimeout(settleTimer);
        undock();
      }
    }, 150);
  });
}
