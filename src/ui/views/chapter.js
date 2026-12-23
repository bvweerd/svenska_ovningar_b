// Chapter page.
import { h } from '../dom.js';
import { inline } from '../md.js';
import { typeName } from '../../core/items/index.js';
import { crumbs, progressBar, splitTheme, plural } from '../shared.js';
import { getResult, chapterProgress, runState, weakItems, openItems, isRoundBased } from '../../app/progress.js';
import { exerciseDone } from '../../app/course-progress.js';
import { examNotice } from '../components/exam-notice.js';
import { chapterHue, canDoList, foldSection, exerciseBadge } from '../components/chapter.js';

export function viewChapter(ch) {
  document.title = `${ch.title} · Svenska övningar`;
  const p = chapterProgress(ch);
  const weak = weakItems(ch);
  const { name, topics } = splitTheme(ch.theme);
  // Where do you continue? The exercise in progress, otherwise the first one not completed yet. A long exercise in
  // rounds (vocabulary) counts as done after one round: you practise it further in rounds and in the review,
  // without having to finish the whole list first.
  const next = ch.exercises.find((ex) => { const r = runState(ch.chapter, ex); return r.started && r.done.size > 0 && r.done.size < r.total; })
    ?? ch.exercises.find((ex) => !exerciseDone(ch, ex))
    ?? ch.exercises.find((ex) => openItems(ch.chapter, ex).length);
  return h('div', {},
    crumbs({ label: 'Start', href: '#/' }, { label: ch.title }),
    h('header', { class: 'page-head chapter-head', style: chapterHue(ch) },
      h('p', { class: 'eyebrow' }, ch.title),
      h('h1', {}, name),
      topics ? h('p', { class: 'lead' }, topics) : null,
      ch.goal || ch.writing
        ? h('ul', { class: 'goals' },
            ch.goal ? h('li', {}, h('strong', {}, 'Doel: '), ch.goal) : null,
            ch.writing ? h('li', {}, h('strong', {}, 'Schrijven: '), ch.writing) : null)
        : null,
      p.itemsDone
        ? h('div', { class: 'chapter-progress' },
            progressBar(p.itemsDone, p.itemsTotal, `${p.itemsDone} van ${p.itemsTotal} vragen gemaakt`),
            h('span', { class: 'muted' }, `${p.itemsDone} van ${p.itemsTotal} vragen gemaakt · ${p.completed} van ${p.exercises} oefeningen afgerond`))
        : null,
      h('div', { class: 'actions chapter-actions' },
        next ? h('a', { class: 'btn primary', href: `#/k/${ch.chapter}/o/${next.id}` }, p.itemsDone ? `Verder: ${next.title}` : `Begin: ${next.title}`) : null,
        weak.length ? h('a', { class: 'btn ghost small', href: `#/k/${ch.chapter}/fouten` }, `Oefen je fouten (${weak.length})`) : null,
        h('a', { class: 'btn ghost small', href: `#/k/${ch.chapter}/mix` }, 'Mix'),
        h('a', { class: 'btn ghost small', href: `#/k/${ch.chapter}/toets` }, 'Toets'),
        // (Almost) nothing done yet: if you already know the material, the placement test lets you skip what you
        // can do.
        p.itemsDone < p.itemsTotal / 4 ? h('a', { class: 'btn ghost small', href: `#/k/${ch.chapter}/instap` }, 'Instaptoets') : null,
        ch.vocab?.length ? h('a', { class: 'btn ghost small', href: `#/k/${ch.chapter}/kaarten` }, 'Flitskaarten') : null),
    ),
    canDoList(ch),
    // Sections are collapsible, so that the page is not endlessly long on a phone. The section where you continue
    // is open; in a new chapter the explanation too.
    ch.grammar.length
      ? foldSection('Grammatica', !p.itemsDone, plural(ch.grammar.length, 'onderwerp', 'onderwerpen'),
          h('ul', { class: 'cards' }, ch.grammar.map((g) =>
            h('li', {}, h('a', { class: 'card', href: `#/k/${ch.chapter}/g/${g.id}` }, h('strong', {}, g.title), h('span', { html: inline(g.summary) }))))),
          h('p', { class: 'small' }, h('a', { href: `#/k/${ch.chapter}/print` }, '🖨 Alle uitleg afdrukken als hand-out (A4)')))
      : null,
    ch.sections.map((s, i) => {
      const done = s.exercises.filter((ex) => getResult(ch.chapter, ex.id)?.completedAt).length;
      const open = next ? s.exercises.includes(next) : i === 0;
      // Everything completed but some questions still open (new, changed, or words that have not come up yet): no
      // tick. Exercises skipped after the placement test count as done, including their questions not done yet.
      const left = done === s.exercises.length
        ? s.exercises.reduce((n, ex) => n + (getResult(ch.chapter, ex.id)?.placed ? 0 : openItems(ch.chapter, ex).length), 0)
        : 0;
      return foldSection(s.title, open,
        done === s.exercises.length
          ? (left ? `${plural(done, 'oefening', 'oefeningen')} afgerond · ${plural(left, 'vraag', 'vragen')} open` : `✓ ${plural(done, 'oefening', 'oefeningen')} afgerond`)
          : `${done} van ${s.exercises.length} afgerond`,
        s.intro ? h('p', { class: 'muted' }, s.intro) : null,
        h('ol', { class: 'exercise-list' }, s.exercises.map((ex) => {
          const types = [...new Set(ex.items.flatMap((i) => (i.type === 'steps' ? i.steps.map((s) => s.type) : [i.type])))];
          return h('li', {},
            h('a', { href: `#/k/${ch.chapter}/o/${ex.id}` },
              h('span', { class: 'ex-title' }, ex.title),
              h('span', { class: 'ex-meta' }, `${plural(ex.items.length, 'vraag', 'vragen')}${isRoundBased(ex) ? `, ${ex.roundSize} per ronde` : ''} · ${types.map(typeName).join(', ')}`),
              exerciseBadge(ch, ex),
            ));
        })));
    }),
    examNotice({ chapter: ch.chapter }),
  );
}
