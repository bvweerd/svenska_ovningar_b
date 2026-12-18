// Slepen van woordtegels (aanvulling op tikken; tikken blijft gewoon werken).
// Muis en pen: slepen begint zodra je beweegt. Touch: eerst even vasthouden (HOLD_MS), zodat een
// veeg over de tegels de pagina nog steeds scrolt. Een vinger of pen wiebelt: pas bij meer dan SLOP_PX
// beweging is het slepen; een vastgehouden tik zonder slepen telt gewoon als tik.
import { h } from '../dom.js';

const HOLD_MS = 220;
const MOVE_PX = 6;
const SLOP_PX = 12;
// Na een vastgehouden tik voeren we de klik zelf uit. Komt de browser er daarna toch nog mee, dan
// negeren we die (anders raakt hij misschien een tegel die inmiddels onder de vinger is geschoven).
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
 * Maakt een element sleepbaar.
 * @param el       de tegel
 * @param opts.onMove(point)  tijdens het slepen (bijvoorbeeld om de invoegplek te tonen)
 * @param opts.onDrop(point)  bij loslaten; point = { x, y } in viewport-coördinaten
 * @param opts.onEnd()        na afloop (ook bij afbreken)
 * @param opts.disabled()     true: niet slepen
 */
export function draggable(el, { onMove = () => {}, onDrop, onEnd = () => {}, disabled = () => false }) {
  // Vasthouden op een telefoon selecteert anders de tekst op de tegel of opent een menu (zie .draggable).
  el.classList.add('draggable');
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('selectstart', (e) => e.preventDefault());
  // Android Chrome beslist bij het neerzetten van de vinger of de browser het scrollen doet. Staat er dan
  // geen niet-passieve touchmove-luisteraar op de tegel, dan scrolt hij (of ververst hij de pagina) en
  // breekt hij het slepen af met pointercancel (issue #89). Daarom staat deze luisteraar er altijd.
  let holding = false;
  el.addEventListener('touchmove', (e) => { if (holding && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('pointerdown', (down) => {
    if (disabled() || down.button !== 0) return;
    const touch = down.pointerType === 'touch';
    // Ook vóór het vasthouden: kleine bewegingen binnen SLOP_PX mogen nog geen scroll starten.
    // Beweegt de vinger verder voordat de tegel vastzit, dan ruimt cleanup op en scrolt de pagina.
    holding = touch;
    const slop = down.pointerType === 'mouse' ? MOVE_PX : SLOP_PX;
    const start = { x: down.clientX, y: down.clientY };
    let ghost = null;
    let holdTimer = null;
    let armed = !touch; // touch: pas na vasthouden
    // Echt versleept (niet alleen vastgehouden)? Zonder beweging is het gewoon een tik: dan geen
    // onDrop en mag de klik door, ook als de vinger langer dan HOLD_MS bleef liggen.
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
    // De invoegplek meten kost een layout: hooguit één keer per beeld.
    let frame = 0;
    const position = (e) => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > slop) dragged = true;
      ghost.style.transform = `translate(${e.clientX - start.x}px, ${e.clientY - start.y}px)`;
      const point = { x: e.clientX, y: e.clientY };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => onMove(point));
    };
    // Tijdens slepen op touch: niet scrollen.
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
        // De klik die op het loslaten volgt, mag de tegel niet ook nog verplaatsen.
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
          if (far) cleanup(); // touch: bewogen vóór het vasthouden → gewoon scrollen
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
        // Lang vastgehouden zonder te slepen: na een long press stuurt de browser vaak geen klik meer.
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

/** Ligt het punt binnen het element (met een marge)? */
export function inside(el, { x, y }, margin = 16) {
  const r = el.getBoundingClientRect();
  return x >= r.left - margin && x <= r.right + margin && y >= r.top - margin && y <= r.bottom + margin;
}

/**
 * Op welke plek in een regel tegels komt een tegel die op dit punt wordt losgelaten?
 * chips: de tegels in de regel (in volgorde). Geeft een index van 0 tot chips.length.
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
