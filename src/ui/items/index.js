// Register of renderers per item type. Each renderer returns:
//   { el, check() → result, reveal(), lock() }     (mc, truefalse and gap also: answer() and restore(value), for the exam)
// A result with { correct: true, advance: true } means: next phase of the same question.
// The pure side of each type (checking, answer hash, checking help) is in core/items/.
import { h, isTouch, scrollBehavior } from '../dom.js';
import { isGradable } from '../../core/items/index.js';
import { mc, multi, sort, truefalse } from './choice.js';
import { gap, translate, transform, table, free, findError } from './text.js';
import { listen } from './listen.js';
import { clock } from './clock.js';
import { order } from './order.js';
import { match, dialogue } from './tap.js';

// ---------- Composite question ----------
// For each step we keep how much of it was right on the first attempt (1 = right the first time, a part for a step
// with several boxes, 0 after help or a revealed answer). share() returns the average: a task with four of the
// five steps right the first time counts as 0.8 in the score (issue #32).
// The app does not check a free writing step (guided writing): it does not count.
function steps(item, ctx) {
  const box = h('div', { class: 'steps' });
  const rendered = [];
  const scores = []; // per step: undefined while the step is in progress without errors, otherwise the part that was right
  let current = 0;
  const addStep = (i) => {
    const r = RENDERERS[item.steps[i].type](item.steps[i], ctx);
    rendered[i] = r;
    const step = h('div', { class: 'step' }, h('span', { class: 'step-no' }, `Stap ${i + 1}`), r.el);
    box.append(step);
    // Do not scroll and do not open the keyboard on a phone; the step comes into view smoothly.
    const first = r.el.querySelector('input, select, textarea, button');
    const touch = isTouch();
    if (first && !(touch && first.matches('input[type="text"], textarea'))) first.focus({ preventScroll: true });
    if (i > 0) requestAnimationFrame(() => step.scrollIntoView?.({ behavior: scrollBehavior(), block: 'nearest' }));
  };
  // After the last step: lock everything. Otherwise add the next step.
  const next = () => {
    rendered[current].lock();
    if (current >= item.steps.length - 1) return false;
    current++;
    addStep(current);
    return true;
  };
  addStep(0);
  return {
    el: box,
    check() {
      const r = rendered[current];
      const res = r.check();
      if (res.correct && res.advance) return res;
      if (res.correct) {
        scores[current] ??= 1;
        if (current < item.steps.length - 1) {
          next();
          return { correct: true, advance: true, newStep: true };
        }
        return res;
      }
      // Wrong (not: empty or "try again"): the part that was right on the first attempt.
      if (!res.empty && !res.retry && !res.neutral) scores[current] ??= res.share ?? 0;
      return res;
    },
    // Show only the current step and then go on to the next: the learner does the rest.
    // → true if there is another step, false if this was the last one.
    revealStep() {
      rendered[current].reveal();
      scores[current] = 0;
      return next();
    },
    // The step in progress (for the rule shown after an error and the Controleer button).
    currentStep: () => item.steps[current],
    // Hint or help at the current step: that step does not count as right the first time.
    noteHelp() {
      scores[current] ??= 0;
    },
    share() {
      const graded = item.steps.map((s, i) => i).filter((i) => isGradable(item.steps[i]));
      return graded.length ? graded.reduce((sum, i) => sum + (scores[i] ?? 0), 0) / graded.length : undefined;
    },
    // Show the whole answer (test): also the steps still to come.
    reveal() {
      rendered[current].reveal();
      rendered[current].lock();
      scores[current] = 0;
      for (let i = current + 1; i < item.steps.length; i++) {
        addStep(i);
        rendered[i].reveal();
        rendered[i].lock();
      }
      current = item.steps.length - 1;
    },
    lock() {
      rendered.forEach((r) => r.lock());
    },
  };
}

export const RENDERERS = { mc, multi, gap, translate, transform, listen, sort, clock, order, dialogue, match, table, truefalse, free, steps, findError };
