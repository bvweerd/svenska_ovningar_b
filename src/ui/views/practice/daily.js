// Dagelijkse herhaling: het dagdoel is wat vandaag klaarstaat (hooguit DAILY_GOAL vragen), met afwisseling
// tussen onderwerpen. Wie het dagdoel heeft gehaald en meer wil, kan doorgaan. Hoeveel er in totaal
// klaarstaat, tonen we niet: dat is geen schuld, de rest schuift door.
import { h } from '../../dom.js';
import { practiceEntries } from '../../../app/content.js';
import { crumbs, practiceView } from '../../shared.js';
import { dueItems, srsStats, INTERVALS, DAILY_GOAL, pickReview, reviewLeft } from '../../../app/progress.js';
import { plural } from './common.js';
import { trackDaily } from '../../../platform/analytics.js';

/** Hoeveel er klaarstaat, in groepjes: is de herhaling per leerling bij te houden (dagdoel ≤ DAILY_GOAL)? */
export const dueBucket = (n) => (n === 0 ? '0' : n <= 20 ? '1-20' : n <= DAILY_GOAL ? `21-${DAILY_GOAL}` : n <= 2 * DAILY_GOAL ? `${DAILY_GOAL + 1}-${2 * DAILY_GOAL}` : `meer-dan-${2 * DAILY_GOAL}`);

const topicOf = (e) => e.item.topic ?? e.ex.topic ?? e.ex.id;
const ROUND = 10;

function boxesBlock(entries) {
  const boxes = srsStats(entries);
  const total = boxes.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const when = (box) => {
  const d = INTERVALS[box];
  if (d === 1) return 'morgen';
  if (d >= 365) return 'na een jaar';
  return d >= 60 ? `na ${Math.round(d / 30)} maanden` : `over ${d} dagen`;
};
  return h('section', { class: 'block' },
    h('h2', {}, 'Hoe goed ken je de stof?'),
    h('p', { class: 'muted' }, 'Elke vraag zit in een doos; de vragen over één woord delen een doos. Heb je hem in één keer goed, dan gaat hij een doos hoger en komt hij later pas terug. Fout? Dan gaat hij twee dozen terug. Bij een lange taak met maar één stap fout blijft hij in zijn doos.'),
    h('ul', { class: 'boxes' }, boxes.map((n, box) => (box === 0 ? null : h('li', {},
      h('span', { class: 'box-label' }, `Doos ${box}`),
      h('span', { class: 'bar' }, h('span', { style: `width:${Math.round((n / total) * 100)}%` })),
      h('span', { class: 'box-n' }, `${n} · terug ${when(box)}`))))));
}

export function viewDaily({ query } = {}) {
  document.title = 'Dagelijkse herhaling · Svenska övningar';
  const entries = practiceEntries();
  const due = dueItems(entries);
  // Eén keer per dag per browser: hoeveel stond er klaar bij het eerste openen (anoniem, in groepjes).
  trackDaily('herhaling', `herhaling/klaar-bij-openen/${dueBucket(due.length)}`);
  const extra = query?.has('meer');
  const goalLeft = reviewLeft(due.length);
  const trail = crumbs({ label: 'Start', href: '#/' }, { label: 'Oefenen', href: '#/oefenen' }, { label: 'Dagelijkse herhaling' });
  if (!due.length || (!goalLeft && !extra)) {
    const total = srsStats(entries).reduce((a, b) => a + b, 0);
    return h('div', {},
      trail,
      h('header', { class: 'page-head' },
        h('h1', {}, 'Dagelijkse herhaling'),
        h('p', { class: 'instruction' }, !total
          ? 'Hier komen de vragen terug die je in de oefeningen hebt gemaakt. Maak eerst een paar oefeningen.'
          : due.length
            ? 'Je dagdoel is gehaald. Knap!'
            : 'Voor vandaag ben je klaar! Morgen staan er weer vragen voor je klaar.'),
        due.length && total
          ? h('div', { class: 'actions' },
              h('a', { class: 'btn ghost', href: '#/oefenen/herhaling?meer' }, 'Toch nog meer doen'))
          : null),
      boxesBlock(entries) ?? h('a', { class: 'btn primary', href: '#/' }, 'Naar de hoofdstukken'),
      h('p', { class: 'exercise-foot' }, h('a', { class: 'btn ghost', href: '#/oefenen' }, '← Terug naar Oefenen')),
    );
  }
  const size = extra ? ROUND : Math.min(ROUND, goalLeft);
  return practiceView(null, {
    title: 'Dagelijkse herhaling',
    instruction: extra
      ? 'Extra herhaling: je dagdoel is al gehaald. De vragen die het eerst weer weg zouden zakken, komen eerst.'
      : `Voor vandaag: ${plural(goalLeft, 'vraag', 'vragen')}. Heb je een vraag in één keer goed, dan komt hij pas later terug.`,
    entries: pickReview(due, size, topicOf),
    again: `#/oefenen/herhaling?${extra ? 'meer&' : ''}${Date.now()}`,
    empty: '',
    review: true,
    backTo: { href: '#/oefenen', label: 'Terug naar Oefenen' },
    left: {
      count: () => (extra ? dueItems(practiceEntries()).length : reviewLeft(dueItems(practiceEntries()).length)),
      more: (n) => (extra ? 'Er staan nog meer vragen klaar.' : `Nog ${plural(n, 'vraag', 'vragen')} op je dagdoel van vandaag.`),
      done: () => (extra
        ? 'Je hebt alle herhaalvragen van vandaag gehad. Wat je fout had of bekeek, komt morgen terug.'
        : dueItems(practiceEntries()).length
          ? `Dagdoel gehaald: ${DAILY_GOAL} vragen herhaald. Er staan nog extra vragen klaar als je wilt; wat je fout had, komt morgen terug.`
          : 'Dagdoel gehaald: je hebt alle herhaalvragen van vandaag gehad. Wat je fout had of bekeek, komt morgen terug.'),
    },
    after: () => (!extra && dueItems(practiceEntries()).length
      ? h('p', {}, h('a', { href: '#/oefenen/herhaling?meer' }, 'Zin in meer? Ga door met extra herhaling.'))
      : null),
  });
}
