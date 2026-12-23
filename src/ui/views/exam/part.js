// One part of a mock exam: start with or without time, answer, hand in, and see the result with explanations.
import { h, fill } from '../../dom.js';
import { inline, markdown } from '../../md.js';
import { plural } from '../../shared.js';
import { RENDERERS } from '../../items/index.js';
import { voiceNote, speedSelect } from '../../components/speak.js';
import { toast } from '../../components/toast.js';
import { stop } from '../../../platform/speech.js';
import { trackEvent, scoreBucket } from '../../../platform/analytics.js';
import { examFormat } from '../../../app/exam.js';
import { getRun, setRun } from '../../../app/exam-runs.js';
import { getExam, saveExam, setLast } from '../../../app/progress.js';
import { savedText } from '../../../app/texts.js';
import { addTime, announceAt, clockText, isAnswered, itemsOf, scorePart, timeLeft, wordCount } from '../../../core/exam/exam.js';
import { examSections } from './sections.js';
import { NOT_OFFICIAL, resultLine, scoredResult, selfCheck } from './result.js';
import { HUB, trail } from './hub.js';

const SAVE_EVERY = 5; // seconds

/** Task and text field for writing. The text is kept by the free writing question itself (app/texts.js). */
function writing(exam, content, { done, onInput }) {
  const ref = { ch: `prov-${exam.id}` };
  const { model, prompt: _, ...item } = content.item;
  const r = RENDERERS.free({ ...item }, { ref, exam: true });
  const area = r.el.querySelector('textarea');
  area.setAttribute('aria-label', `Jouw tekst: ${content.theme}`);
  const count = h('p', { class: 'muted' });
  const draw = () => { count.textContent = plural(wordCount(area.value), 'woord', 'woorden'); };
  draw();
  area.addEventListener('input', () => { draw(); onInput?.(); });
  if (done) r.lock();
  return h('div', { class: 'exam-writing' },
    h('section', { class: 'passage', lang: 'sv' }, h('h2', {}, content.theme), h('div', { html: markdown(content.task) }),
      h('ul', { class: 'exam-words', 'aria-label': 'Hulpwoorden' }, content.words.map((w) => h('li', {}, w)))),
    r.el, count,
    done ? h('details', { class: 'model', open: true }, h('summary', {}, 'Voorbeeldtekst'), h('div', { lang: 'sv', html: markdown(model) })) : null);
}

const speaking = (content) => content.tasks.map((t) => h('section', { class: 'exam-section' },
  h('h2', { lang: 'sv' }, t.title),
  h('p', { class: 'instruction' }, t.instruction),
  h('div', { class: 'passage', lang: 'sv' }, t.theme ? h('h3', {}, t.theme) : null, h('ul', {}, t.points.map((p) => h('li', {}, p))))));

export function viewExamPart(exam, part, { signal }) {
  const key = `${exam.id}/${part.id}`;
  const content = exam.parts[part.id];
  const scored = Array.isArray(content);
  const items = scored ? itemsOf(content).map(({ item }) => item) : [];
  const href = `${HUB}/${exam.id}/${part.id}`;
  const back = () => h('a', { class: 'btn ghost', href: `${HUB}/${exam.id}` }, `← Terug naar ${exam.title}`);
  document.title = `${part.title} · ${exam.title}`;
  const root = h('div', { class: 'exam' });
  let run = getRun(key);
  let leave = null; // cleans up the state on screen: clock, listeners

  let warned = false;
  const save = () => {
    if (setRun(key, run) || warned) return;
    warned = true;
    toast('Je browser kan je antwoorden niet bewaren. Lever dit onderdeel in voordat je de pagina sluit.', { ms: 15000 });
  };

  /** Draws the page for the state of the run. moved: the learner did something, so the focus goes to the top. */
  function show({ moved = false } = {}) {
    leave?.abort();
    leave = new AbortController();
    const state = !run ? intro() : run.doneAt ? result() : working(leave.signal);
    fill(root, trail({ label: 'Proefexamens', href: HUB }, { label: exam.title, href: `${HUB}/${exam.id}` }, { label: part.title }), state,
      h('p', { class: 'exercise-foot' }, back()));
    if (!moved) return;
    // The router only looks at the first state of the page (see ui/router.js).
    root.closest('main')?.classList.toggle('wide', !!root.querySelector('.reading-layout'));
    window.scrollTo(0, 0);
    root.querySelector('h1').focus({ preventScroll: true });
  }
  const head = (...rest) => h('header', { class: 'page-head' },
    h('p', { class: 'eyebrow' }, exam.title),
    h('h1', { tabindex: '-1' }, h('span', { lang: 'sv' }, part.title), `: ${part.nl}`), rest);

  function intro() {
    const before = getExam(key);
    const start = (timed) => {
      run = { timed, used: 0, answers: {}, plays: {} };
      save();
      setLast(href, `${exam.title} · ${part.title}`);
      show({ moved: true });
    };
    return [
      head(h('p', { class: 'lead' }, part.intro)),
      before ? h('div', { class: 'summary' }, h('h2', {}, 'Je laatste uitslag'), h('p', {}, `${resultLine(part, before)}.`),
        before.total ? scoredResult(part, content, before) : null) : null,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => start(true) }, `Start met tijd (${part.minutes} minuten)`),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => start(false) }, 'Zonder tijd oefenen')),
      h('p', { class: 'muted' }, `${scored ? 'De goede antwoorden zie je pas na het inleveren. ' : ''}Als de tijd om is, wordt je werk vanzelf ingeleverd.`),
      part.skill === 'listen' ? voiceNote() : null,
    ];
  }

  function working(off) {
    const clock = h('span', { role: 'timer', class: 'exam-clock' });
    const count = h('span', {});
    const spoken = h('span', { class: 'sr-only', role: 'status' });
    const answered = () => items.filter((i) => isAnswered(i, run.answers[i.id])).length;
    const drawBar = () => {
      clock.textContent = run.timed ? `Nog ${clockText(timeLeft(run.used, part.minutes))}` : 'Zonder tijd';
      count.textContent = scored ? `${answered()} van ${items.length} beantwoord` : '';
    };
    let last = Date.now();
    let ticks = 0;
    const tick = () => {
      const now = Date.now();
      const before = timeLeft(run.used, part.minutes);
      run.used = addTime(run.used, now - last);
      last = now;
      const left = timeLeft(run.used, part.minutes);
      if (run.timed && !left) return handIn(true);
      const minutes = run.timed ? announceAt(before, left) : null;
      if (minutes) spoken.textContent = `Nog ${plural(minutes, 'minuut', 'minuten')}.`;
      if (++ticks % SAVE_EVERY === 0) save();
      drawBar();
    };
    const timer = setInterval(tick, 1000);
    off.addEventListener('abort', () => clearInterval(timer));
    window.addEventListener('pagehide', save, { signal: off });
    document.addEventListener('visibilitychange', save, { signal: off });

    const ask = () => {
      const open = items.length - answered();
      if (open && !confirm(`Je hebt ${plural(open, 'vraag', 'vragen')} nog niet (helemaal) beantwoord. Toch inleveren?`)) return;
      handIn(false);
    };
    const handInLabel = part.skill === 'speak' ? 'Klaar' : 'Inleveren';
    const button = (cls) => h('button', { type: 'button', class: `btn primary ${cls}`, onclick: ask }, handInLabel);
    drawBar();
    const body = scored
      ? examSections(part, content, run, {
          signal: off,
          onAnswer: (item, value) => { run.answers[item.id] = value; save(); drawBar(); },
          onPlayed: (k, n) => { run.plays[k] = n; save(); },
          onRead: () => { run.read = true; save(); },
        })
      : part.skill === 'write' ? writing(exam, content, {}) : speaking(content);
    return [
      head(h('p', { class: 'instruction' }, part.intro)),
      part.skill === 'listen' ? h('div', { class: 'passage-controls' }, speedSelect(), voiceNote()) : null,
      h('div', { class: 'score exam-bar' }, clock, count, button('small'), spoken),
      body,
      h('div', { class: 'actions exam-end' }, button('')),
    ];
  }

  const textNow = () => savedText(`prov-${exam.id}/${content.item?.id}`)?.text ?? '';
  const saveChecks = () => saveExam(key, {
    checks: run.checks, of: examFormat.checks[part.id].length, timed: run.timed, ...(part.skill === 'write' ? { words: run.words } : {}),
  });

  function handIn(expired) {
    // The words before the page changes: without storage the text is only in the field.
    if (part.skill === 'write') run.words = wordCount(root.querySelector('textarea')?.value ?? textNow());
    stop();
    run = { ...run, doneAt: Date.now(), expired };
    if (scored) {
      const { score, total, wrong } = scorePart(content, run.answers);
      saveExam(key, { score, total, wrong, timed: run.timed, ...(run.read ? { read: true } : {}) });
      trackEvent(`proefexamen/${key}/klaar/${scoreBucket(score / total)}`, `${exam.title} · ${part.title}`);
    } else {
      run.checks = [];
      saveChecks();
      trackEvent(`proefexamen/${key}/klaar`, `${exam.title} · ${part.title}`);
    }
    save();
    setLast(`${HUB}/${exam.id}`, exam.title);
    show({ moved: true });
  }

  function result() {
    const outcome = scored ? scorePart(content, run.answers) : null;
    const next = examFormat.parts[examFormat.parts.indexOf(part) + 1];
    const again = () => {
      run = null;
      setRun(key, null);
      show({ moved: true });
    };
    const actions = h('div', { class: 'actions' },
      next ? h('a', { class: 'btn primary', href: `${HUB}/${exam.id}/${next.id}` }, `Volgend onderdeel: ${next.title}`) : null,
      h('button', { type: 'button', class: 'btn ghost', onclick: again }, 'Opnieuw'));
    const late = run.expired ? h('p', { class: 'feedback info' }, 'De tijd is om. Je werk is vanzelf ingeleverd.') : null;
    if (scored) {
      return [
        head(late),
        h('div', { class: 'summary' }, h('h2', {}, `Uitslag: ${outcome.score} van ${outcome.total} punten`),
          scoredResult(part, content, { ...outcome, read: run.read }), h('p', { class: 'muted' }, NOT_OFFICIAL), actions),
        h('p', { class: 'instruction', html: inline('Hieronder staan je antwoorden, met uitleg bij elke vraag.') }),
        examSections(part, content, run, { done: true, signal: leave.signal }),
      ];
    }
    return [
      head(late),
      part.skill === 'write' ? writing(exam, content, { done: true }) : speaking(content),
      h('div', { class: 'summary' },
        selfCheck(part, examFormat.checks[part.id], content, run.checks ?? [], (checks) => { run.checks = checks; save(); saveChecks(); }),
        h('p', { class: 'muted' }, NOT_OFFICIAL), actions),
    ];
  }

  signal.addEventListener('abort', () => {
    leave?.abort();
    stop();
    // Leaving halfway: keep the time up to now. A run that was wiped meanwhile stays wiped.
    if (run && !run.doneAt && getRun(key)) save();
  });
  show();
  return root;
}
