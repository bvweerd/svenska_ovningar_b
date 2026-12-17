// Jouw statistieken: hoe gaat het, vooral didactisch bekeken (dozen, beheersing, doelen, lastige onderwerpen).
import { h, fill } from '../dom.js';
import { course, practiceEntries } from '../../app/content.js';
import { crumbs, progressBar, splitTheme, findTopic, plural } from '../shared.js';
import {
  chapterProgress, canDoStatus, getTest, srsStats, weakItems, streak, CANDO_BOX, reviewedToday, todayGoal, dueItems,
  progressStore, boxHistory,
} from '../../app/progress.js';
import { badgeSummary } from './badges.js';

const BOX_TEXT = [
  null,
  'Net fout gegaan of nog onzeker: komt morgen terug.',
  'Na een fout weer goed: komt over vier dagen terug.',
  'Eén keer goed: komt over tien dagen terug.',
  'Twee keer goed: beheerst, komt na ruim drie weken terug.',
  'Zit erin: twee maanden.',
  'Stevig: vijf maanden.',
  'Lange termijn: een jaar.',
];

// De dozen in drie groepen, zodat de grafiek leesbaar blijft (de details staan in de tabel en bij een staaf).
const GROUPS = [
  { label: `Onzeker (doos 1–2)`, from: 1, to: 2, cls: 'g1' },
  { label: 'Eén keer goed (doos 3)', from: 3, to: 3, cls: 'g2' },
  { label: `Beheerst (doos ${CANDO_BOX}+)`, from: CANDO_BOX, to: 99, cls: 'g3' },
];
const UNITS = [
  { unit: 'day', label: 'Dagen', n: 30 },
  { unit: 'week', label: 'Weken', n: 26 },
  { unit: 'month', label: 'Maanden', n: 12 },
];
const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const dayLabel = (s) => { const [, m, d] = s.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };
const periodLabel = (p, unit) => {
  if (unit === 'day') return dayLabel(p.start);
  if (unit === 'week') return `week van ${dayLabel(p.start)}`;
  const [y, m] = p.start.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
const shortLabel = (p, unit) => (unit === 'month' ? MONTHS[Number(p.start.split('-')[1]) - 1] : dayLabel(p.start));
const groupSum = (counts, g) => counts.reduce((s, n, i) => s + (i + 1 >= g.from && i + 1 <= g.to ? n : 0), 0);

/** Hoe de dozen zich ontwikkelen: gestapelde staven per dag, week of maand; tik een staaf voor de cijfers. */
function boxChart(entries) {
  const root = h('div', { class: 'box-history' });
  let unitIdx = 0;
  let sel = null;
  const draw = () => {
    const { unit, n } = UNITS[unitIdx];
    const data = boxHistory(entries, unit, n);
    if (sel === null || sel >= data.length) sel = data.length - 1;
    const max = Math.max(1, ...data.map((p) => p.counts.reduce((s, x) => s + x, 0)));
    const unitStep = 10 ** Math.floor(Math.log10(max));
    const top = (Math.ceil((max / unitStep) * 2) / 2) * unitStep;
    const p = data[sel];
    const every = Math.ceil(data.length / 6);
    fill(root,
      h('h3', {}, 'Zo groeit je geheugen'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Per' }, UNITS.map((u, i) => h('button', {
        type: 'button', class: `btn small${i === unitIdx ? ' primary' : ' ghost'}`, 'aria-pressed': String(i === unitIdx),
        onclick: () => { unitIdx = i; sel = null; draw(); },
      }, u.label))),
      h('ul', { class: 'bh-legend' }, GROUPS.map((g) => h('li', {}, h('span', { class: `bh-key ${g.cls}` }), g.label))),
      data.length < 2
        ? h('p', { class: 'muted small' }, 'De app houdt vanaf nu per dag bij hoe je dozen gevuld zijn. Kom over een paar dagen terug: dan zie je hier hoe het groeit.')
        : null,
      h('div', { class: 'bh-plot' },
        h('div', { class: 'bh-axis muted small', 'aria-hidden': 'true' }, h('span', {}, String(top)), h('span', {}, String(Math.round(top / 2))), h('span', {}, '0')),
        h('div', { class: 'bh-bars', style: `--n:${data.length}` }, data.map((d, i) => h('button', {
          type: 'button', class: `bh-col${i === sel ? ' sel' : ''}`,
          'aria-label': `${periodLabel(d, unit)}: ${GROUPS.map((g) => `${g.label} ${groupSum(d.counts, g)}`).join(', ')}`,
          onclick: () => { sel = i; draw(); },
        }, h('span', { class: 'bh-stack', style: `height:${(d.counts.reduce((s, x) => s + x, 0) / top) * 100}%` },
          [...GROUPS].reverse().map((g) => {
            const v = groupSum(d.counts, g);
            return v ? h('span', { class: `bh-seg ${g.cls}`, style: `flex-grow:${v}` }) : null;
          })),
        h('span', { class: `bh-x muted${i === data.length - 1 ? ' last' : ''}${i === 0 ? ' first' : ''}` }, i % every === (data.length - 1) % every ? shortLabel(d, unit) : ''))))),
      p ? h('p', { class: 'bh-detail small' },
        h('strong', {}, `${periodLabel(p, unit)}${p.end === data[data.length - 1].end && sel === data.length - 1 ? ' (nu)' : ''}: `),
        GROUPS.map((g) => `${groupSum(p.counts, g)} ${g.label.split(' (')[0].toLowerCase()}`).join(' · '),
        h('br'),
        h('span', { class: 'muted' }, p.counts.map((c, i) => `doos ${i + 1}: ${c}`).join(' · '))) : null,
      data.length > 1
        ? h('details', { class: 'bh-table' }, h('summary', {}, 'Als tabel'),
            h('table', {},
              h('thead', {}, h('tr', {}, h('th', {}, ''), p.counts.map((_, i) => h('th', {}, `Doos ${i + 1}`)))),
              h('tbody', {}, [...data].reverse().map((d) => h('tr', {}, h('th', {}, periodLabel(d, unit)), d.counts.map((c) => h('td', {}, String(c))))))))
        : null);
  };
  draw();
  return root;
}

export function viewStats() {
  document.title = 'Jouw statistieken · Svenska övningar';
  const open = course.filter((c) => c.available);
  const state = progressStore.get();
  const items = Object.values(state.items ?? {});
  const graded = items.filter((r) => r.s !== 'free');
  const firstTry = graded.filter((r) => r.s === 'good').length;
  const entries = practiceEntries();
  const boxes = srsStats(entries);
  const inBoxes = boxes.reduce((a, b) => a + b, 0);
  const s = streak();
  const badges = badgeSummary();

  // Lastige onderwerpen: waar de meeste vragen nu fout staan (laatste poging).
  const weakByTopic = new Map();
  for (const ch of open) {
    for (const { ex, item } of weakItems(ch)) {
      const t = item.topic ?? ex.topic;
      if (!t || t === 'woordenschat') continue;
      const key = `${ch.chapter}/${t}`;
      weakByTopic.set(key, { ch, topic: t, n: (weakByTopic.get(key)?.n ?? 0) + 1 });
    }
  }
  const hardest = [...weakByTopic.values()].sort((a, b) => b.n - a.n).slice(0, 6);

  const tile = (value, label) => h('div', { class: 'stat-tile' }, h('strong', {}, value), h('span', {}, label));

  return h('div', { class: 'stats' },
    crumbs({ label: 'Start', href: '#/' }, { label: 'Voortgang', href: '#/voortgang' }, { label: 'Statistieken' }),
    h('header', { class: 'page-head' },
      h('h1', {}, 'Jouw statistieken'),
      h('p', { class: 'lead' }, 'Hoe het gaat, op basis van wat de app nakijkt. Alles staat alleen op dit apparaat (en op je andere apparaten als je synchroniseert).')),
    !graded.length
      ? h('p', {}, 'Nog niets te zien: maak eerst een paar oefeningen.')
      : [
          h('div', { class: 'stat-tiles' },
            tile(String(graded.length), 'vragen gemaakt'),
            tile(`${Math.round((firstTry / graded.length) * 100)}%`, 'in één keer goed (laatste poging)'),
            tile(String((state.days ?? []).length), plural((state.days ?? []).length, 'oefendag', 'oefendagen').replace(/^\d+ /, '')),
            tile(s.days ? `${s.days}` : '0', 'dagen op rij'),
            tile(`${reviewedToday()}/${todayGoal(dueItems(entries).length)}`, 'herhaald vandaag'),
            tile(`${badges.earned}/${badges.total}`, 'prestaties')),

          inBoxes
            ? h('section', { class: 'block' },
                h('h2', {}, 'Je geheugen in dozen'),
                h('p', { class: 'muted' }, `Elke vraag die je gemaakt hebt, zit in een doos; de vragen over één woord uit de woordenlijst delen een doos. In één keer goed: een doos hoger, en hij komt later terug. Fout: twee dozen terug (bij een lange taak met één stap fout blijft hij in zijn doos). Vanaf doos ${CANDO_BOX} telt een vraag mee voor de kan-doen-doelen.`),
                h('ul', { class: 'boxes' }, boxes.map((n, box) => (box === 0 ? null : h('li', {},
                  h('span', { class: 'box-label' }, `Doos ${box}`),
                  h('span', { class: 'bar' }, h('span', { style: `width:${Math.round((n / inBoxes) * 100)}%` })),
                  h('span', { class: 'box-n' }, `${n}`),
                  h('span', { class: 'box-text muted small' }, BOX_TEXT[box] ?? ''))))),
                boxChart(entries))
            : null,

          (() => {
            const progress = new Map(open.map((ch) => [ch, chapterProgress(ch)]));
            const started = open.filter((ch) => progress.get(ch).itemsDone);
            return h('section', { class: 'block' },
              h('h2', {}, 'Per hoofdstuk'),
              h('ul', { class: 'chapter-stats' }, started.map((ch) => {
                const p = progress.get(ch);
                // Beheerst: van de vragen die in de herhaling kunnen komen (zonder vrij schrijven en leesteksten).
                const pool = practiceEntries([ch]);
                const known = srsStats(pool).reduce((n, v, box) => n + (box >= CANDO_BOX ? v : 0), 0);
                const goals = canDoStatus(ch);
                const test = getTest(ch.chapter);
                return h('li', {},
                  h('a', { href: `#/k/${ch.chapter}` }, h('strong', {}, `${ch.chapter} · ${splitTheme(ch.theme).name}`)),
                  h('span', { class: 'stat-row' }, h('span', { class: 'muted small' }, 'Gemaakt'), progressBar(p.itemsDone, p.itemsTotal, `${p.itemsDone} van ${p.itemsTotal} vragen gemaakt`)),
                  h('span', { class: 'stat-row' }, h('span', { class: 'muted small' }, 'Beheerst'), progressBar(known, pool.length, `${known} van ${pool.length} vragen beheerst (doos ${CANDO_BOX} of hoger)`)),
                  h('span', { class: 'muted small' }, [
                    goals.length ? `Doelen ${goals.filter((g) => g.done).length} van ${goals.length}` : null,
                    test ? `toets ${Math.round(test.best * 100)}%` : 'nog geen toets',
                  ].filter(Boolean).join(' · ')));
              })),
              started.length < open.length
                ? h('p', { class: 'muted small' }, `${plural(open.length - started.length, 'hoofdstuk', 'hoofdstukken')} nog niet begonnen.`)
                : null);
          })(),

          hardest.length
            ? h('section', { class: 'block' },
                h('h2', {}, 'Wat nog lastig is'),
                h('p', { class: 'muted' }, 'Onderwerpen met de meeste vragen die je de laatste keer fout had of waarvan je het antwoord bekeek.'),
                h('ul', { class: 'hard-list' }, hardest.map(({ ch, topic, n }) => {
                  const found = findTopic(topic, ch);
                  return h('li', {},
                    found ? h('a', { href: found.href }, found.card.title) : h('span', {}, topic),
                    h('span', { class: 'muted' }, ` · ${ch.title} · ${plural(n, 'vraag', 'vragen')}`));
                })),
                h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/herhalen' }, 'Oefen je fouten')))
            : null,
        ],
  );
}
