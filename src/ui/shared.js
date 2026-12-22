// Gedeelde onderdelen voor alle pagina's.
import { h, isTouch, scrollBehavior } from './dom.js';
import { course } from '../app/content.js';
import { itemCard } from './items/item-card.js';
import { recordItem, getPref, setPref } from '../app/progress.js';

/** Na een goed antwoord vanzelf naar de volgende vraag (instelling op de pagina Instellingen, per apparaat). */
export const autoNext = () => getPref('autoNext', true) !== false;
export const setAutoNext = (on) => setPref('autoNext', !!on);
import { trackEvent, itemSummary, STATUS_LABEL } from '../platform/analytics.js';
import { spokenText, reviewVersion, isGradable } from '../core/items/index.js';
import { keyboardOpen, fitField } from './components/keyboard.js';

export const chapterByNo = (n) => course.find((c) => c.chapter === Number(n));

/** Voert go uit na ms, tenzij de gebruiker intussen tikt, scrolt of typt. */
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

/** Boodschap bij de eindscore: kort en eerlijk, met een volgende stap. */
export function scoreMessage(good, total) {
  if (!total) return 'Knap gedaan.';
  const r = good / total;
  if (r === 1) return 'Alles in één keer goed. Knap gedaan!';
  if (r >= 0.8) return 'Knap gedaan. Kijk nog even naar wat niet meteen goed ging.';
  if (r >= 0.5) return 'Goed bezig. De vragen hieronder komen terug bij „Oefen je fouten” en in de dagelijkse herhaling.';
  return 'Dit is nog lastig. Lees de uitleg nog eens en doe de oefening daarna opnieuw.';
}

/**
 * De vakjes van een tabel die bij de eerste poging fout waren, als „köpa, säga” (de eerste kolom van de
 * rij). Heeft een rij meer vakjes, dan met de kolom erbij: „köpa (Preteritum)”. Zonder gegevens: null.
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
 * Lijstje met de vragen die niet in één keer goed waren. Een vraag met meer vakjes of stappen waarvan een
 * deel meteen goed was (share), staat apart onder „Bijna goed”, met dat deel erbij: één fout vakje in een
 * tabel is iets anders dan een vraag die helemaal fout ging (issue #39).
 * Bij een tabel staan alleen de vakjes die de eerste keer fout waren (issue #58).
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

// ---------- Oefenronde ----------
/**
 * @param items  [{ item, ctx, label?, ref?: { ch, ex, idx, outside? } }]
 * @param opts   { onFinish(good, total), offset?: { done, good, total } }
 */
export function exerciseRunner(items, { onFinish, offset = { done: 0, good: 0, total: 0 }, onItem, advanceAfterReveal = false }) {
  let done = offset.done;
  let good = offset.good;
  const missed = []; // vragen uit deze ronde die niet in één keer goed waren
  const all = offset.total || items.length;
  const score = h('div', { class: 'score', 'aria-live': 'polite' });
  const summary = h('div', { class: 'summary', hidden: true });
  const updateScore = () => {
    score.replaceChildren(h('span', {}, `${done} van ${all} beantwoord · ${good} in één keer goed`));
  };
  updateScore();
  const cards = [];
  let finished = 0;
  // Nog maar één open vraag: dan kan „Later” niets meer, dus weg met die knop.
  const hideLastSkip = () => {
    const open = cards.filter((c) => !c.isFinished());
    if (open.length === 1) {
      const btn = open[0].querySelector('.skip-btn');
      if (btn) btn.hidden = true;
    }
  };
  // „Later”: de vraag gaat naar het eind van de ronde; door naar de volgende open vraag.
  const skip = (card) => {
    const pos = cards.indexOf(card);
    const next = cards.slice(pos + 1).find((c) => !c.isFinished()) ?? cards.slice(0, pos).find((c) => !c.isFinished());
    if (!next) return void hideLastSkip(); // de laatste open vraag: overslaan kan niet meer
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
          // De vaste vraag-id (spaties → -), zodat tellingen bij een vraag blijven als de volgorde verandert.
          const qid = String(ref.ex.items[ref.idx]?.id ?? ref.idx + 1).replace(/\s+/g, '-');
          trackEvent(`vraag/${ref.ch}/${ref.ex.id}/${qid}/${STATUS_LABEL[status]}`, `H${ref.ch} · ${ref.ex.title} · ${itemSummary(item)}`);
          // Herhaling apart: hoe goed onthoud je wat in doos N zat? (woord of andere vraag). Met de vraag in het pad:
          // GoatCounter telt een pad één keer per bezoek, en een vraag komt hooguit één keer per dag in de herhaling.
          if (ref.review && ref.box) trackEvent(`herhaling/${ref.ex.generated ? 'woord' : 'overig'}/doos-${ref.box}/${STATUS_LABEL[status]}/${ref.ch}/${ref.ex.id}/${qid}`, `Herhaling · doos ${ref.box}`);
        }
        onItem?.(items[i], r);
        done++;
        finished++;
        if (r.firstTry && !r.neutral) good++;
        else if (!r.neutral) missed.push({ item, share: r.share, fields: r.fields });
        updateScore();
        hideLastSkip();
        // Vanzelf door naar de volgende vraag. Op een telefoon iets later (net genoeg om „Goed!” te
        // zien), en niet als je intussen
        // tikt of scrolt (dan zou de pagina onder je vinger wegschuiven); de knop blijft als uitweg.
        // Staat „vanzelf verder” uit (pagina Instellingen), dan alleen de knop.
        const touch = isTouch();
        const auto = autoNext();
        const advance = (label, go, ms) => {
          if (!auto) return void card.offerNext(label, () => go({ tapped: true }));
          if (!touch) return void setTimeout(go, ms);
          card.offerNext(label, () => go({ tapped: true }));
          afterPause(go, ms + 200);
        };
        // Antwoord net getoond: even laten staan. (Een vraag in stappen die je na een bekeken stap zelf
        // goed afmaakte, telt wel als bekeken, maar gaat gewoon door.)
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
        // Na een goed antwoord door naar de volgende open vraag.
        if (shown && !advanceAfterReveal) return;
        const pos = cards.indexOf(card);
        const next = cards.slice(pos + 1).find((c) => !c.isFinished()) ?? cards.find((c) => !c.isFinished());
        if (!next) return;
        // Getypt op een telefoon: de cursor meteen in het volgende tekstveld, nog tijdens de tik of Enter,
        // zodat het toetsenbord open blijft (iOS opent het alleen vanuit een tik). Daarna schuift de pagina mee.
        if (touch && auto && r.typed && !shown && next.takeKeyboard()) {
          // Met het toetsenbord open is de vaste balk bovenaan uit beeld: dan niet scrollIntoView (die laat
          // ruimte voor die balk en zet de kop van de vraag buiten beeld), maar de vraag passend in beeld zetten.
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
  // Bij openen: cursor in de eerste vraag zonder te scrollen (niet op touchscreens, i.v.m. het toetsenbord).
  if (matchMedia('(pointer: fine)').matches) setTimeout(() => cards[0]?.focusFirst({ scroll: false }), 50);
  return [list, score, summary];
}

/**
 * Oefenronde met losse vragen uit één of meer hoofdstukken (mix, fouten).
 * entries: [{ item, ex, idx, chapter }]
 */
/**
 * @param backTo  { href, label } waar „terug” heen gaat; standaard het hoofdstuk, of de start.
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
      // Een lange taak: hier maar een paar stappen (issue #97). Vastleggen gebeurt op de hele taak (ref).
      item: reviewVersion(item),
      ref: { ch: owner.chapter, ex, idx, outside: true, review, ...(review && rec ? { box: rec.box } : {}) },
      label: `${ch ? '' : `${owner.title} · `}${ex.instruction.replace(/\*\*|\*/g, '')}`,
      ctx: { topic: ex.topic, fixedOrder: !!ex.fixedOrder, findTopic: (t) => findTopic(t, owner) },
    };
  });
  const [list, score, summary] = exerciseRunner(items, {
    onFinish: (good, total, missed) => {
      const heading = [h('h2', {}, `Klaar! ${good} van ${total} in één keer goed.`), progressBar(good, total, `${good} van ${total} in één keer goed`), missedList(missed)];
      // left: hoeveel er na deze ronde nog openstaat (fouten, herhaalvragen); 0 = alles klaar.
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
    // Altijd een weg terug, ook halverwege de ronde.
    h('p', { class: 'exercise-foot' }, h('a', { class: 'btn ghost', href: to.href }, `← ${to.label}`)),
  );
}

