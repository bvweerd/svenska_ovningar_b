// The questions of a part of the mock exam that the app scores: to answer, and after handing in with the explanation.
import { h } from '../../dom.js';
import { inline, markdown } from '../../md.js';
import { RENDERERS } from '../../items/index.js';
import { displayAnswer } from '../../../core/check/normalize.js';
import { gradeItem, pointKeys } from '../../../core/exam/exam.js';
import { examAudio, transcript } from '../../components/exam-audio.js';

const wide = () => typeof matchMedia === 'function' && matchMedia('(min-width: 1000px)').matches;

/** What was right, and why. Colour is never the only sign. */
function feedback(item, right, answered) {
  const why = item.explain ? h('p', { class: 'explain', html: inline(item.explain) }) : null;
  if (right.every(Boolean)) return h('div', { class: 'feedback good' }, h('p', {}, 'Goed.'), why);
  if (item.type === 'gap' && item.gaps.length > 1) {
    return h('div', { class: 'feedback bad' },
      h('p', {}, `${right.filter(Boolean).length} van ${right.length} goed.`),
      h('ul', {}, item.gaps.map((g, i) => (right[i] ? null
        : h('li', {}, `Gat ${i + 1}: `, h('strong', { lang: 'sv' }, displayAnswer(g.answers)), '. ', h('span', { html: inline(g.explain) }))))));
  }
  const answer = item.type === 'mc' ? item.options[item.answer] : item.type === 'truefalse' ? (item.answer ? 'Rätt' : 'Fel') : displayAnswer(item.gaps[0].answers);
  return h('div', { class: 'feedback bad' },
    h('p', {}, answered ? 'Niet goed.' : 'Niet beantwoord.'),
    h('p', {}, 'Goed antwoord: ', h('strong', { lang: 'sv', html: inline(answer) })), why);
}

function question(item, no, value, { done, onAnswer }) {
  const keys = pointKeys(item).length;
  const r = RENDERERS[item.type](item, {});
  const name = keys > 1 ? `${no}–${no + keys - 1}` : String(no);
  const card = h('article', { class: 'item', 'data-id': item.id, 'aria-label': `Vraag ${name}` },
    h('div', { class: 'item-head' }, h('span', { class: 'item-no' }, name)), r.el);
  if (value !== undefined) r.restore(value);
  if (!done) {
    const save = () => onAnswer(item, r.answer());
    r.el.addEventListener('input', save);
    r.el.addEventListener('change', save);
    return card;
  }
  const right = gradeItem(item, value);
  if (item.type === 'gap') {
    r.mark(right);
  } else {
    // Mark the right option too, and leave the learner's own choice as it was.
    r.check();
    r.reveal();
    r.restore(value);
  }
  r.lock();
  const answered = [].concat(value ?? []).some((v) => v !== '');
  card.append(feedback(item, right, answered));
  return card;
}

/** Phone: a button that shows the text of the questions in view, once the text itself is out of view. */
function textButton(blocks, signal) {
  const body = h('div', { class: 'passage-body', lang: 'sv' });
  const title = h('strong', { lang: 'sv' });
  const sheet = h('dialog', { class: 'text-sheet', 'aria-label': 'Tekst' },
    h('div', { class: 'text-sheet-head' }, title, h('button', { type: 'button', class: 'btn ghost small', onclick: () => sheet.close() }, 'Sluiten')), body);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener('close', () => { btn.style.visibility = ''; });
  let current = null;
  const btn = h('button', { type: 'button', class: 'text-fab', hidden: true, onclick: () => {
    title.textContent = current.title;
    body.innerHTML = markdown(current.text);
    sheet.showModal();
    btn.style.visibility = 'hidden';
  } }, '📄 Tekst');
  setTimeout(() => {
    if (signal.aborted || typeof IntersectionObserver !== 'function') return;
    const seen = new Map();
    const watcher = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target, e.isIntersecting));
      current = blocks.find((b) => seen.get(b.questions) && !seen.get(b.passage)) ?? null;
      btn.hidden = !current;
    }, { rootMargin: '-110px 0px 0px' });
    blocks.forEach((b) => { watcher.observe(b.passage); watcher.observe(b.questions); });
    signal.addEventListener('abort', () => watcher.disconnect());
  }, 0);
  return [btn, sheet];
}

/**
 * @param part      { skill } from format.yaml
 * @param sections  exam.parts[part.id]
 * @param run       { timed, answers, plays } (see app/exam-runs.js)
 * @param opts      { done, onAnswer(item, value), onPlayed(key, n), onRead(), signal }
 */
export function examSections(part, sections, run, opts) {
  let no = 1;
  const withText = [];
  const textOf = (id) => sections.find((s) => s.id === id)?.blocks.find((b) => b.text);
  const drawBlock = (section, block, i) => {
    const items = h('div', { class: 'items' }, block.items.map((item) => {
      const card = question(item, no, run.answers[item.id], opts);
      no += pointKeys(item).length;
      return card;
    }));
    if (part.skill === 'listen') {
      const key = `${section.id}/${i}`;
      const sound = opts.done
        ? h('details', { class: 'passage-toggle' }, h('summary', {}, 'Wat je hoorde'), transcript(block))
        : null;
      const label = section.blocks.length > 1 ? `Fragment ${i + 1}` : 'Start het geluid';
      return h('div', { class: 'exam-block' },
        block.title ? h('h3', { lang: 'sv' }, block.title) : null,
        examAudio(block, { label, limit: opts.done || !run.timed ? null : section.plays ?? 1, played: run.plays[key] ?? 0, onPlayed: (n) => opts.onPlayed?.(key, n), onRead: opts.onRead }),
        sound, items);
    }
    const source = block.textFrom ? textOf(block.textFrom) : block;
    if (!source.text) return h('div', { class: 'exam-block' }, items);
    const body = h('div', { class: 'passage-body', lang: 'sv', html: markdown(source.text) });
    const passage = h('section', { class: 'passage', 'aria-label': `Tekst: ${source.title}`, tabindex: '0' },
      h('h3', { lang: 'sv' }, source.title),
      block.textFrom ? h('details', { class: 'passage-toggle', open: wide() }, h('summary', {}, `De tekst van ${sections.find((s) => s.id === block.textFrom).title}`), body) : body);
    const questions = h('div', { class: 'reading-questions' }, items);
    withText.push({ title: source.title, text: source.text, passage, questions });
    return h('div', { class: 'exam-block reading-layout' }, passage, questions);
  };
  const drawn = sections.map((section) => h('section', { class: 'exam-section' },
    h('h2', { lang: 'sv' }, section.title),
    h('p', { class: 'instruction' }, section.instruction),
    section.blocks.map((block, i) => drawBlock(section, block, i))));
  return [drawn, withText.length ? textButton(withText, opts.signal) : null];
}
