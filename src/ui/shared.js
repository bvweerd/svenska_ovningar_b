// Shared parts for all pages.
import { h, isTouch, scrollBehavior } from './dom.js';
import { course } from '../app/content.js';
import { itemCard } from './items/item-card.js';
import { recordItem, getPref, setPref } from '../app/progress.js';

/** After a correct answer go to the next question automatically (setting on the Instellingen page, per device). */
export const autoNext = () => getPref('autoNext', true) !== false;
export const setAutoNext = (on) => setPref('autoNext', !!on);
import { trackEvent, itemSummary, STATUS_LABEL } from '../platform/analytics.js';
import { spokenText, reviewVersion, isGradable } from '../core/items/index.js';
import { keyboardOpen, fitField } from './components/keyboard.js';

export const chapterByNo = (n) => course.find((c) => c.chapter === Number(n));

/** Runs go after ms, unless the user taps, scrolls or types in the meantime. */
function afterPause(go, ms) {
  const events = ['pointerdown', 'touchmove', 'wheel', 'keydown'];
  const stop = () => events.forEach((e) => removeEventListener(e, cancel, true));
  const cancel = () => {
    clearTimeout(timer);
    stop();
  };
  const timer = setTimeout(() => {
    stop();
    go();
  }, ms);
  events.forEach((e) => addEventListener(e, cancel, { capture: true, passive: true }));
}

export function findTopic(topic, preferChapter) {
  const order = [preferChapter, ...course.filter((c) => c !== preferChapter)].filter(Boolean);
  for (const ch of order) {
    const card = ch.grammar?.find((g) => g.id === topic);
    if (card) return { card, href: `#/k/${ch.chapter}/g/${card.id}`, chapter: ch };
  }
  return null;
}

/** "Werk en solliciteren · lijdende vorm …" → { name: 'Werk en solliciteren', topics: 'lijdende vorm …' } */
export function splitTheme(theme = '') {
  const [name, ...rest] = String(theme).split(' · ');
  return { name, topics: rest.join(' · ') };
}

export { plural } from '../core/text.js';

export function crumbs(...parts) {
  return h('nav', { class: 'crumbs', 'aria-label': 'Kruimelpad' },
    parts.map((p, i) => [i ? h('span', { class: 'sep', 'aria-hidden': 'true' }, '›') : null, p.href ? h('a', { href: p.href }, p.label) : h('span', {}, p.label)]),
  );
}

export function progressBar(done, total, label) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return h('span', { class: 'progress', title: label },
    h('span', { class: 'bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label },
      h('span', { style: `width:${pct}%` })),
    h('span', { class: 'pct' }, `${pct}%`));
}

/** Message with the final score: short and honest, with a next step. */
export function scoreMessage(good, total) {
  if (!total) return 'Knap gedaan.';
  const r = good / total;
  if (r === 1) return 'Alles in één keer goed. Knap gedaan!';
  if (r >= 0.8) return 'Knap gedaan. Kijk nog even naar wat niet meteen goed ging.';
  if (r >= 0.5) return 'Goed bezig. De vragen hieronder komen terug bij „Oefen je fouten” en in de dagelijkse herhaling.';
  return 'Dit is nog lastig. Lees de uitleg nog eens en doe de oefening daarna opnieuw.';
}

/**
 * The boxes of a table that were wrong on the first attempt, as "köpa, säga" (the first column of the row). If a
 * row has several boxes, the column is added: "köpa (Preteritum)". Without data: null.
 */
export function wrongCells(item, fields) {
  if (item.type !== 'table' || !fields?.length) return null;
  const out = [];
  let k = 0;
  item.rows.forEach((row) => {
    const inputs = row.map((cell, c) => (cell && typeof cell === 'object' ? c : -1)).filter((c) => c >= 0);
    inputs.forEach((c) => {
      if (fields[k++] !== false) return;
      const label = String(row[0] ?? '');
      out.push(inputs.length > 1 ? `${label} (${item.columns?.[c] ?? c + 1})` : label);
    });
  });
  return out.length ? out.join(', ') : null;
}

/**
 * List of the questions that were not right the first time. A question with several boxes or steps of which a part
 * was right at once (share) is listed separately under "Bijna goed" (almost right), with that part: one wrong box
 * in a table is not the same as a question that went completely wrong (issue #39).
 * For a table only the boxes that were wrong the first time are listed (issue #58).
 * @param missed  [{ item, share?, fields? }]
 */
export function missedList(missed) {
  if (!missed?.length) return null;
  const line = ({ item, share, fields }) => {
    const say = spokenText(item);
    const cells = wrongCells(item, fields);
    return h('li', {}, h('span', { lang: say ? 'sv' : null }, say ?? cells ?? itemSummary(item)),
      share > 0 ? h('span', { class: 'muted' }, ` (${Math.round(share * 100)}% goed)`) : null);
  };
  const partial = missed.filter((m) => m.share > 0);
  const wrong = missed.filter((m) => !(m.share > 0));
  return h('div', { class: 'missed' },
    wrong.length ? h('h3', {}, wrong.length === 1 ? 'Deze ging nog niet meteen goed' : 'Deze gingen nog niet meteen goed') : null,
    wrong.length ? h('ul', {}, wrong.slice(0, 8).map(line)) : null,
    partial.length ? h('h3', {}, 'Bijna goed') : null,
    partial.length ? h('ul', {}, partial.slice(0, 8).map(line)) : null);
}

export const statusOf = (r) => (r.neutral ? 'free' : r.revealed ? 'revealed' : r.firstTry ? 'good' : 'wrong');

// ---------- Practice round ----------
/**
 * @param items  [{ item, ctx, label?, ref?: { ch, ex, idx, outside? } }]
 * @param opts   { onFinish(good, total), offset?: { done, good, total } }
 */
export function exerciseRunner(items, { onFinish, offset = { done: 0, good: 0, total: 0 }, onItem, advanceAfterReveal = false }) {
  let done = offset.done;
  let good = offset.good;
  const missed = []; // questions from this round that were not right the first time
  const all = offset.total || items.length;
  const score = h('div', { class: 'score', 'aria-live': 'polite' });
  const summary = h('div', { class: 'summary', hidden: true });
  const updateScore = () => {
    score.replaceChildren(h('span', {}, `${done} van ${all} beantwoord · ${good} in één keer goed`));
  };
  updateScore();
  const cards = [];
  let finished = 0;
  // Only one open question left: "Later" has no use any more, so hide that button.
  const hideLastSkip = () => {
    const open = cards.filter((c) => !c.isFinished());
    if (open.length === 1) {
      const btn = open[0].querySelector('.skip-btn');
      if (btn) btn.hidden = true;
    }
  };
  // "Later": the question goes to the end of the round; go on to the next open question.
  const skip = (card) => {
    const pos = cards.indexOf(card);
    const next = cards.slice(pos + 1).find((c) => !c.isFinished()) ?? cards.slice(0, pos).find((c) => !c.isFinished());
    if (!next) return void hideLastSkip(); // the last open question: skipping is no longer possible
    cards.splice(pos, 1);
    cards.push(card);
    list.append(card);
    next.focusFirst();
  };
  const list = h('div', { class: 'items' },
    items.map(({ item, ctx, label, ref }, i) => {
      const card = itemCard(item, { ...ctx, ...(ref ? { ref } : {}), onSkip: items.length > 1 ? skip : undefined }, offset.done + i + 1, (r) => {
        if (ref) {
          const status = statusOf(r);
          recordItem(ref.ch, ref.ex, ref.idx, status, { outside: !!ref.outside, review: !!ref.review, share: r.share, ...(item.type === 'steps' ? { shown: item.steps.filter(isGradable).length } : {}) });
          // The fixed question id (spaces → -), so that counts stay with a question when the order changes.
          const qid = String(ref.ex.items[ref.idx]?.id ?? ref.idx + 1).replace(/\s+/g, '-');
          trackEvent(`vraag/${ref.ch}/${ref.ex.id}/${qid}/${STATUS_LABEL[status]}`, `H${ref.ch} · ${ref.ex.title} · ${itemSummary(item)}`);
          // Review separately: how well do you remember what was in box N? (word or other question). With the
          // question in the path: GoatCounter counts a path once per visit, and a question comes up at most once a
          // day in the review.
          if (ref.review && ref.box) trackEvent(`herhaling/${ref.ex.generated ? 'woord' : 'overig'}/doos-${ref.box}/${STATUS_LABEL[status]}/${ref.ch}/${ref.ex.id}/${qid}`, `Herhaling · doos ${ref.box}`);
        }
        onItem?.(items[i], r);
        done++;
        finished++;
        if (r.firstTry && !r.neutral) good++;
        else if (!r.neutral) missed.push({ item, share: r.share, fields: r.fields });
        updateScore();
        hideLastSkip();
        // Go to the next question automatically. On a phone slightly later (just enough to see "Goed!"), and not
        // if you tap or scroll in the meantime (the page would move away under your finger); the button stays as a
        // way out.
        // If "vanzelf verder" (continue automatically) is off (Instellingen page), only the button.
        const touch = isTouch();
        const auto = autoNext();
        const advance = (label, go, ms) => {
          if (!auto) return void card.offerNext(label, () => go({ tapped: true }));
          if (!touch) return void setTimeout(go, ms);
          card.offerNext(label, () => go({ tapped: true }));
          afterPause(go, ms + 200);
        };
        // Answer just revealed: leave it on screen for a moment. (A question in steps that you completed correctly
        // yourself after revealing a step counts as revealed, but simply goes on.)
        const shown = r.revealed && !r.answered;
        if (finished === items.length) {
          summary.hidden = false;
          summary.replaceChildren(...onFinish(good, done, missed).filter(Boolean));
          const toSummary = () => {
            summary.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
            summary.querySelector('.btn.primary')?.focus({ preventScroll: true });
          };
          advance('Naar de uitslag ↓', toSummary, shown ? 1200 : 600);
          return;
        }
        // After a correct answer go on to the next open question.
        if (shown && !advanceAfterReveal) return;
        const pos = cards.indexOf(card);
        const next = cards.slice(pos + 1).find((c) => !c.isFinished()) ?? cards.find((c) => !c.isFinished());
        if (!next) return;
        // Typed on a phone: put the cursor in the next text field at once, still during the tap or Enter, so that
        // the keyboard stays open (iOS only opens it from a tap). After that the page scrolls along.
        if (touch && auto && r.typed && !shown && next.takeKeyboard()) {
          // With the keyboard open the fixed bar at the top is out of view: then no scrollIntoView (it leaves room
          // for that bar and puts the head of the question out of view), but fit the question into view.
          setTimeout(() => {
            const field = document.activeElement;
            if (keyboardOpen() && next.contains(field)) fitField(field);
            else next.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
          }, 700);
          return;
        }
        advance('Volgende vraag ↓', ({ tapped = false } = {}) => next.focusFirst({ keyboard: tapped }), shown ? 1500 : 600);
      }, label);
      cards.push(card);
      return card;
    }),
  );
  // On opening: cursor in the first question without scrolling (not on touchscreens, because of the keyboard).
  if (matchMedia('(pointer: fine)').matches) setTimeout(() => cards[0]?.focusFirst({ scroll: false }), 50);
  return [list, score, summary];
}

/**
 * Practice round with separate questions from one or more chapters (mix, mistakes).
 * @param entries  [{ item, ex, idx, chapter }]
 * @param backTo   { href, label } where "back" leads; by default the chapter, or the home page.
 */
export function practiceView(ch, { title, instruction, entries, again, empty, left, review = false, after, backTo }) {
  const trail = ch
    ? [{ label: 'Start', href: '#/' }, { label: ch.title, href: `#/k/${ch.chapter}` }, { label: title }]
    : [{ label: 'Start', href: '#/' }, { label: title }];
  const to = backTo ?? (ch ? { href: `#/k/${ch.chapter}`, label: 'Terug naar het hoofdstuk' } : { href: '#/', label: 'Naar de start' });
  const back = h('a', { class: 'btn ghost', href: to.href }, to.label);
  if (!entries.length) {
    return h('div', {},
      crumbs(...trail),
      h('header', { class: 'page-head' }, h('h1', {}, title), h('p', { class: 'instruction' }, empty)),
      back);
  }
  const items = entries.map(({ item, ex, idx, chapter, rec }) => {
    const owner = chapter ?? ch;
    return {
      // A long task: only a few steps here (issue #97). The result is recorded on the whole task (ref).
      item: reviewVersion(item),
      ref: { ch: owner.chapter, ex, idx, outside: true, review, ...(review && rec ? { box: rec.box } : {}) },
      label: `${ch ? '' : `${owner.title} · `}${ex.instruction.replace(/\*\*|\*/g, '')}`,
      ctx: { topic: ex.topic, fixedOrder: !!ex.fixedOrder, findTopic: (t) => findTopic(t, owner) },
    };
  });
  const [list, score, summary] = exerciseRunner(items, {
    onFinish: (good, total, missed) => {
      const heading = [h('h2', {}, `Klaar! ${good} van ${total} in één keer goed.`), progressBar(good, total, `${good} van ${total} in één keer goed`), missedList(missed)];
      // left: how much is still open after this round (mistakes, review questions); 0 = all done.
      const n = left ? left.count() : null;
      if (n === 0) {
        back.className = 'btn primary';
        return [...heading, h('p', {}, typeof left.done === 'function' ? left.done() : left.done), after?.() ?? null, h('div', { class: 'actions' }, back)];
      }
      return [
        ...heading,
        n ? h('p', {}, left.more(n)) : null,
        h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: again }, 'Nog een ronde'), back),
      ];
    },
  });
  return h('div', {},
    crumbs(...trail),
    h('header', { class: 'page-head' }, h('h1', {}, ch ? `${title}: ${ch.title}` : title), h('p', { class: 'instruction' }, instruction)),
    score, list, summary,
    // Always a way back, also halfway through the round.
    h('p', { class: 'exercise-foot' }, h('a', { class: 'btn ghost', href: to.href }, `← ${to.label}`)),
  );
}

