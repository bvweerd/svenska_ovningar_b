// On-screen keyboard on a phone: is it open, and how do you bring a question into view properly?
//
// With the keyboard open only the visible part (visualViewport) can be seen. The fixed bar at the top belongs to
// the whole page and is then often out of view. So the calculations here use what is really visible, not a fixed
// space for that bar.
import { isTouch } from '../dom.js';

/** Is the on-screen keyboard open? */
export function keyboardOpen() {
  const vv = window.visualViewport;
  return !!vv && isTouch() && window.innerHeight - vv.height > 120;
}

/** How much of the top of the visible part is covered by the fixed bars (header, score)? */
function coveredTop(vv) {
  // The bars are adjacent (header, below it the score): keep adding while the next one follows directly.
  let bottom = vv.offsetTop;
  for (const el of document.querySelectorAll('.topbar, .score')) {
    const r = el.getBoundingClientRect();
    if (r.height && r.top <= bottom + 2 && r.bottom > bottom) bottom = r.bottom;
  }
  return bottom - vv.offsetTop;
}

/**
 * Brings the question of this text field into view so that you can read it while typing: the head of the question
 * at the top, and the field above the letter bar and the keyboard. If that does not fit, the field takes priority:
 * just above the letter bar, with as much of the question as possible above it.
 */
export function fitField(field) {
  const vv = window.visualViewport;
  if (!vv || !field?.isConnected) return;
  const card = field.closest('.item') ?? field;
  const bar = document.querySelector('.charbar.docked');
  const below = bar?.offsetHeight ? bar.offsetHeight + 6 : 0;
  const top = vv.offsetTop + coveredTop(vv) + 8;
  const bottom = vv.offsetTop + vv.height - below - 8;
  const c = card.getBoundingClientRect();
  const f = field.getBoundingClientRect();
  let by = c.top - top;
  if (f.bottom - by > bottom) by = Math.min(f.bottom - bottom, f.top - top);
  if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: 'instant' });
}
