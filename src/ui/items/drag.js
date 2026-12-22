// Dragging word tiles (in addition to tapping; tapping keeps working).
// Mouse and pen: dragging starts as soon as you move. Touch: first hold for a moment (HOLD_MS), so that a swipe over the
// tiles still scrolls the page. A finger or pen wobbles: only a movement of more than SLOP_PX is a drag; a held
// tap without dragging simply counts as a tap.
import { h } from '../dom.js';

const HOLD_MS = 220;
const MOVE_PX = 6;
const SLOP_PX = 12;
// After a held tap we perform the click ourselves. If the browser still sends one afterwards, we ignore it
// (otherwise it might hit a tile that has moved under the finger in the meantime).
const LATE_CLICK_MS = 350;

function swallowNextClick() {
  const block = (c) => {
    if (!c.isTrusted) return;
    c.stopImmediatePropagation();
    c.preventDefault();
    done();
  };
  const done = () => {
    clearTimeout(timer);
    document.removeEventListener('click', block, { capture: true });
  };
  const timer = setTimeout(done, LATE_CLICK_MS);
  document.addEventListener('click', block, { capture: true });
}

/**
 * Makes an element draggable.
 * @param el       the tile
 * @param opts.onMove(point)  while dragging (for example to show the insertion position)
 * @param opts.onDrop(point)  on release; point = { x, y } in viewport coordinates
 * @param opts.onEnd()        afterwards (also when cancelled)
 * @param opts.disabled()     true: do not drag
 */
export function draggable(el, { onMove = () => {}, onDrop, onEnd = () => {}, disabled = () => false }) {
  // A long press on a phone would otherwise select the text on the tile or open a menu (see .draggable).
  el.classList.add('draggable');
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('selectstart', (e) => e.preventDefault());
  // When the finger touches down, Android Chrome decides whether the browser does the scrolling. If the tile has
  // no non-passive touchmove listener at that moment, the browser scrolls (or refreshes the page) and aborts the
  // drag with pointercancel (issue #89). That is why this listener is always present.
  let holding = false;
  el.addEventListener('touchmove', (e) => { if (holding && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('pointerdown', (down) => {
    if (disabled() || down.button !== 0) return;
    const touch = down.pointerType === 'touch';
    // Also before the hold has completed: small movements within SLOP_PX must not start a scroll yet. If the
    // finger moves further before the tile is picked up, cleanup runs and the page scrolls.
    holding = touch;
    const slop = down.pointerType === 'mouse' ? MOVE_PX : SLOP_PX;
    const start = { x: down.clientX, y: down.clientY };
    let ghost = null;
    let holdTimer = null;
    let armed = !touch; // touch: only after holding
    // Really dragged (not just held)? Without movement it is simply a tap: then no onDrop, and the click may go
    // through, even if the finger stayed down longer than HOLD_MS.
    let dragged = false;

    const begin = () => {
      window.getSelection?.()?.removeAllRanges();
      const r = el.getBoundingClientRect();
      ghost = h('span', { class: 'chip drag-ghost', 'aria-hidden': 'true' }, el.textContent);
      ghost.style.left = `${r.left}px`;
      ghost.style.top = `${r.top}px`;
      document.body.append(ghost);
      el.classList.add('dragging');
    };
    // Measuring the insertion position costs a layout: at most once per frame.
    let frame = 0;
    const position = (e) => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > slop) dragged = true;
      ghost.style.transform = `translate(${e.clientX - start.x}px, ${e.clientY - start.y}px)`;
      const point = { x: e.clientX, y: e.clientY };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => onMove(point));
    };
    // While dragging on touch: do not scroll.
    const noScroll = (e) => { if (ghost) e.preventDefault(); };
    const cleanup = () => {
      holding = false;
      clearTimeout(holdTimer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', noScroll);
      ghost?.remove();
      el.classList.remove('dragging', 'held');
      if (ghost && dragged) {
        // The click that follows the release must not move the tile as well.
        const block = (c) => { c.stopImmediatePropagation(); c.preventDefault(); };
        el.addEventListener('click', block, { capture: true, once: true });
        setTimeout(() => el.removeEventListener('click', block, { capture: true }), 0);
      }
      if (ghost) setTimeout(onEnd, 0);
    };
    const move = (e) => {
      const far = Math.hypot(e.clientX - start.x, e.clientY - start.y) > slop;
      if (!ghost) {
        if (!armed) {
          if (far) cleanup(); // touch: moved before the hold completed → just scroll
          return;
        }
        if (!far) return;
        begin();
      }
      position(e);
    };
    const up = (e) => {
      const heldTap = touch && ghost && !dragged;
      if (ghost && dragged) onDrop({ x: e.clientX, y: e.clientY });
      cleanup();
      if (heldTap && inside(el, { x: e.clientX, y: e.clientY }, SLOP_PX)) {
        // Held for long without dragging: after a long press the browser often sends no click.
        swallowNextClick();
        el.click();
      }
    };
    const cancel = () => cleanup();
    if (touch) {
      holdTimer = setTimeout(() => {
        armed = true;
        begin();
        el.classList.add('held');
      }, HOLD_MS);
      document.addEventListener('touchmove', noScroll, { passive: false });
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  });
}

/** Is the point inside the element (with a margin)? */
export function inside(el, { x, y }, margin = 16) {
  const r = el.getBoundingClientRect();
  return x >= r.left - margin && x <= r.right + margin && y >= r.top - margin && y <= r.bottom + margin;
}

/**
 * At which position in a line of tiles does a tile land when released at this point?
 * chips: the tiles in the line (in order). Returns an index from 0 to chips.length.
 */
export function dropIndex(chips, { x, y }) {
  let n = 0;
  for (const c of chips) {
    const r = c.getBoundingClientRect();
    const cy = r.top + r.height / 2;
    const before = cy < y - r.height / 2 || (Math.abs(cy - y) <= r.height / 2 && r.left + r.width / 2 < x);
    if (before) n++;
  }
  return n;
}
