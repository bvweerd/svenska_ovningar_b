// Home page.
import { h } from '../dom.js';
import { course, levels } from '../../app/content.js';
import { SITE_TEXT, SIBLING } from '../../config.js';
import { homeNotices } from '../onboarding.js';
import { dueCount, streakText } from './practice/common.js';
import { progressBar, splitTheme, plural } from '../shared.js';
import { chapterProgress, canDoStatus } from '../../app/progress.js';
import { continueTarget } from '../../app/course-progress.js';
import { chapterHue } from '../components/chapter.js';
import { badgeSummary } from './badges.js';
import { levelTestState } from './practice/level-test.js';

export function viewHome() {
  document.title = 'Svenska övningar';
  const last = continueTarget();
  const open = course.filter((c) => c.available);
  const level = levelTestState();
  // Begin where the level test says, if that was done.
  const first = level.start ?? open[0];
  // Progress over all chapters, only if something has been done.
  // As a sentence, not as a bar: after a few exercises a bar over all material is still at 0%.
  // Calculate once per chapter: for the total and for the card of the chapter.
  const progress = new Map(open.map((c) => [c, chapterProgress(c)]));
  const totals = open.reduce((t, c) => {
    const p = progress.get(c);
    return { done: t.done + p.itemsDone, completed: t.completed + p.completed };
  }, { done: 0, completed: 0 });
  return h('div', { class: 'home' },
    h('section', { class: 'hero' },
      h('h1', {}, 'Svenska övningar'),
      h('p', { class: 'lead' }, SITE_TEXT.lead),
      // First visit: a clear button to start right away, even before the explanation.
      !last && first
        ? h('div', { class: 'actions hero-actions' },
            h('a', { class: 'btn primary', href: `#/k/${first.chapter}` }, `Begin met ${first.title.toLowerCase()}: ${splitTheme(first.theme).name}`),
            level.status === 'new' ? h('a', { class: 'btn ghost', href: '#/niveautoets' }, 'Ken je al wat Zweeds? Doe de niveautoets') : null)
        : null,
      totals.done
        ? h('p', { class: 'overall' }, totals.completed
            ? `Je hebt al ${plural(totals.completed, 'oefening', 'oefeningen')} afgerond en ${plural(totals.done, 'vraag', 'vragen')} gemaakt.`
            : `Je hebt al ${plural(totals.done, 'vraag', 'vragen')} gemaakt.`)
        : null,
      h('p', { class: 'muted' }, SIBLING.home[0], h('a', { href: SIBLING.href }, SIBLING.home[1]), SIBLING.home[2]),
    ),
    // Continuing is the most important: before the notices about the app and the explanation.
    last
      ? h('a', { class: 'continue', href: last.href },
          h('span', { class: 'eyebrow' }, 'Verder waar je gebleven was'),
          h('strong', {}, last.title), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'))
      : null,
    homeNotices(),
    h('div', { class: 'today' },
      level.status === 'busy' ? levelCard(level) : null,
      (() => {
        const due = dueCount();
        return h('a', { class: 'continue alt', href: due ? '#/oefenen/herhaling' : '#/oefenen' },
          h('span', { class: 'eyebrow' }, due ? 'Dagelijkse herhaling' : 'Oefenen'),
          h('strong', {}, due ? `${due} ${due === 1 ? 'vraag staat' : 'vragen staan'} voor je klaar` : 'Werkwoordtrainer, flitskaarten en snelle rondes'),
          h('span', { class: 'streak-line' }, streakText()));
      })(),
      // Show badges only when something has been done.
      totals.done
        ? (() => {
            const b = badgeSummary();
            return h('a', { class: 'continue alt', href: '#/prestaties' },
              h('span', { class: 'eyebrow' }, 'Prestaties'),
              h('strong', {}, b.earned ? `${b.earned} van ${b.total} behaald` : 'Je eerste prestatie is dichtbij'),
              h('span', { class: 'streak-line' }, 'Wat je beheerst, doelen, toetsen en oefendagen.'));
          })()
        : null,
      level.status === 'done' || (level.status === 'new' && last) ? levelCard(level) : null,
    ),
    (levels.length ? levels : [{ id: null }]).map((lv) => [
      lv.id ? h('div', { class: 'level-head' }, h('h2', {}, lv.title), lv.intro ? h('p', { class: 'muted' }, lv.intro) : null) : null,
      h('ol', { class: 'chapters', start: course.find((c) => !lv.id || c.level === lv.id)?.chapter },
      course.filter((c) => !lv.id || c.level === lv.id).map((ch) => {
        const p = progress.get(ch) ?? null;
        const { name, topics } = splitTheme(ch.theme);
        const inner = [
          h('span', { class: 'ch-num' }, ch.title),
          h('span', { class: 'ch-title' }, name),
          topics ? h('span', { class: 'ch-theme' }, topics) : null,
          ch.available
            ? (p.itemsDone
                ? [progressBar(p.itemsDone, p.itemsTotal, `${p.itemsDone} van ${p.itemsTotal} vragen gemaakt`),
                   h('span', { class: 'ch-stats' }, `${p.completed} van ${p.exercises} oefeningen afgerond${goalsLine(ch)}`)]
                : h('span', { class: 'ch-stats' }, plural(p.exercises, 'oefening', 'oefeningen')))
            : h('span', { class: 'soon' }, 'Binnenkort'),
        ];
        return h('li', { class: `ch-card${ch.available ? '' : ' disabled'}`, style: chapterHue(ch) },
          ch.available ? h('a', { href: `#/k/${ch.chapter}` }, inner) : h('div', {}, inner));
      }),
    )]),
  );
}

/** The level test: continue it, see the last result, or do it. */
const levelCard = ({ title, text }) => h('a', { class: 'continue alt', href: '#/niveautoets' },
  h('span', { class: 'eyebrow' }, 'Niveautoets'), h('strong', {}, title), h('span', { class: 'streak-line' }, text));

/** " · 1 van 3 doelen" (1 of 3 goals) if a goal has been achieved. */
function goalsLine(ch) {
  const st = canDoStatus(ch);
  const done = st.filter((x) => x.done).length;
  return done ? ` · ${done} van ${st.length} doelen` : '';
}
