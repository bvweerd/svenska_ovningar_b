// Matching and ordering a dialogue by tapping (handy on a phone, also works with a keyboard).
import { h, fill } from '../dom.js';
import { shuffle } from '../../core/content/build.js';
import { gradeMatch, gradeDialogue } from '../../core/check/grade.js';
import { prompt, displayOrder } from './fields.js';
import { draggable, inside } from './drag.js';


// ---------- Matching: choose a row, then tap the meaning ----------
export function match(item, ctx) {
  const n = item.pairs.length;
  const order = shuffle(item.pairs.map((_, i) => i));
  // The left side is in random order too (unless shuffle: false): otherwise a fixed series (Monday … Sunday) gives
  // away the answer.
  const rowOrder = displayOrder(item, item.pairs.length);
  const chosen = item.pairs.map(() => null); // chosen[row] = index of the chosen right side
  let active = rowOrder[0];
  let locked = false;
  let marks = null; // after checking: true/false per row
  const rows = h('div', { class: 'tap-match', role: 'list' });
  const bank = h('div', { class: 'chips bank', 'aria-label': 'Betekenissen' });

  /** The next empty row (in the order shown), starting from the row after `after`. */
  const nextEmpty = (after = null) => {
    const start = after === null ? 0 : rowOrder.indexOf(after) + 1;
    for (let k = 0; k < n; k++) {
      const i = rowOrder[(start + k) % n];
      if (chosen[i] === null) return i;
    }
    return -1;
  };
  const draw = () => {
    fill(rows, rowOrder.map((i) => {
      const [left] = item.pairs[i];
      const value = chosen[i];
      const slot = h('button', {
        type: 'button',
        class: `match-slot${value === null ? ' empty' : ''}${i === active && !locked ? ' active' : ''}`,
        disabled: locked,
        'aria-label': value === null ? `Kies een betekenis voor ${left}` : `${left}: ${item.pairs[value][1]}. Tik om te wissen.`,
        onclick: () => {
          if (value !== null) chosen[i] = null;
          marks = null;
          active = i;
          draw();
          bank.querySelector('button:not(.used)')?.focus({ preventScroll: true });
        },
      }, value === null ? '…' : item.pairs[value][1]);
      return h('div', { class: `match-row${marks ? (marks[i] ? ' ok' : ' bad') : ''}`, role: 'listitem' },
        h('span', { class: 'match-left', lang: 'sv' }, left), slot);
    }));
    // Chosen meanings stay as an empty space, so that the rest does not move under your finger.
    fill(bank, order.map((r) => chosen.includes(r)
      ? h('button', { type: 'button', class: 'chip used', disabled: true, tabindex: '-1', 'aria-hidden': 'true' }, item.pairs[r][1])
      : h('button', {
        type: 'button',
        class: 'chip',
        disabled: locked,
        onclick: () => {
          if (active < 0 || chosen[active] !== null) active = nextEmpty();
          if (active < 0) return;
          chosen[active] = r;
          marks = null;
          const done = nextEmpty(active);
          active = done;
          draw();
          if (done < 0) ctx.auto?.();
          else bank.querySelector('button:not(.used)')?.focus({ preventScroll: true });
        },
      }, item.pairs[r][1])));
  };
  draw();
  const el = h('div', {}, prompt(item.prompt ?? 'Kies een woord en tik dan de betekenis aan.'), rows, bank);
  return {
    el,
    check() {
      const res = gradeMatch(chosen, item);
      marks = res.fields ?? null;
      if (!res.correct && marks) {
        // Wrong matches go back to the bank, so that you can choose them again.
        chosen.forEach((v, i) => { if (!marks[i]) chosen[i] = null; });
        active = nextEmpty();
      }
      draw();
      return res;
    },
    reveal() {
      item.pairs.forEach((_, i) => (chosen[i] = i));
      marks = item.pairs.map(() => true);
      draw();
    },
    lock() {
      locked = true;
      draw();
    },
  };
}

// ---------- Dialogue: put the lines in the right order by tapping ----------
export function dialogue(item) {
  // One list in random order (never already correct). Tap a line and then another: they swap places. After
  // Controleer the correct lines are fixed (green); you go on swapping the rest.
  let order = item.lines.map((_, i) => i);
  while (order.length > 1 && order.every((v, i) => v === i)) order = shuffle(order);
  let selected = null;
  let locked = false;
  let marks = order.map(() => null); // per position: true = correct (fixed), false = wrong, null = not checked yet
  const list = h('ol', { class: 'dialogue tap swap', lang: 'sv', 'aria-label': 'Dialoog: tik twee regels aan om ze te wisselen' });
  const tap = (pos) => {
    if (selected === null) selected = pos;
    else if (selected === pos) selected = null;
    else {
      [order[selected], order[pos]] = [order[pos], order[selected]];
      marks[selected] = marks[pos] = null;
      selected = null;
    }
    draw();
    list.querySelectorAll('button')[pos]?.focus({ preventScroll: true });
  };
  // Dragging (mouse at once, touch after a short hold): the line moves to the position where you release it.
  const free = (pos) => !locked && marks[pos] !== true;
  const target = (p) => [...list.children].findIndex((li) => inside(li, p, 0));
  const showDrop = (p) => {
    const at = target(p);
    [...list.children].forEach((li, k) => li.classList.toggle('drop', k === at));
  };
  const endDrag = () => [...list.children].forEach((li) => li.classList.remove('drop'));
  const dropAt = (from) => (p) => {
    const to = target(p);
    if (to < 0 || to === from || !free(to)) return;
    if (marks.some((m) => m === true)) {
      // After checking, the correct lines are fixed: then swap, so that they do not move along.
      [order[from], order[to]] = [order[to], order[from]];
    } else {
      const [line] = order.splice(from, 1);
      order.splice(to, 0, line);
    }
    marks = marks.map((m) => (m === true ? m : null));
    selected = null;
    draw();
  };
  const draw = () => fill(list, order.map((lineNo, pos) => {
    const btn = h('button', {
      type: 'button',
      class: 'line-btn',
      disabled: locked || marks[pos] === true,
      'aria-pressed': String(selected === pos),
      onclick: () => tap(pos),
    }, item.lines[lineNo]);
    draggable(btn, { disabled: () => !free(pos), onMove: showDrop, onDrop: dropAt(pos), onEnd: endDrag });
    return h('li', { class: [marks[pos] === true ? 'ok' : marks[pos] === false ? 'bad' : '', selected === pos ? 'selected' : ''].join(' ').trim() }, btn);
  }));
  draw();
  const el = h('div', {},
    prompt(item.prompt ?? 'Zet de dialoog in de goede volgorde.'),
    h('p', { class: 'hint' }, 'Houd een regel even vast en sleep hem naar de goede plek. Of tik een regel aan en daarna een andere: die twee wisselen van plaats.'),
    list);
  return {
    el,
    check() {
      const res = gradeDialogue(order, item);
      marks = order.map((v, i) => v === i);
      selected = null;
      draw();
      return res;
    },
    reveal() {
      order = item.lines.map((_, i) => i);
      marks = order.map(() => true);
      draw();
    },
    lock() {
      locked = true;
      draw();
    },
  };
}
