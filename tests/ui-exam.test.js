// @vitest-environment happy-dom
// The pages of the mock exam: every part of every version, the state in progress, the result and the sound.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';

const spoken = [];
window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
Object.defineProperty(window, 'speechSynthesis', {
  configurable: true,
  value: {
    paused: false, resume() {}, cancel() {}, addEventListener() {},
    getVoices: () => [{ name: 'Alva', lang: 'sv-SE', voiceURI: 'alva' }],
    speak(u) { spoken.push(u); setTimeout(() => u.onend?.(), 0); },
  },
});

// The site's own exams, or a small one on a site without exams: the pages are shared code and are tested in both repos.
vi.mock('../src/app/exam.js', async (original) => {
  const real = await original();
  if (real.exams.length) return real;
  const { format, exam } = await import('./helpers/sample-exam.js');
  const exams = [real.prepareExam(exam)];
  return { ...real, examFormat: format, exams, examById: (id) => exams.find((e) => e.id === id) ?? null, partById: (id) => format.parts.find((p) => p.id === id) ?? null };
});

const { exams, examFormat } = await import('../src/app/exam.js');
const P = await import('../src/app/progress.js');
const { getRun } = await import('../src/app/exam-runs.js');
const { viewExamHub, viewExam } = await import('../src/ui/views/exam/hub.js');
const { viewExamPart } = await import('../src/ui/views/exam/part.js');
const { examAudio } = await import('../src/ui/components/exam-audio.js');
const { examNotice } = await import('../src/ui/components/exam-notice.js');
const { itemsOf } = await import('../src/core/exam/exam.js');

let page;
const open = (exam, id) => {
  page?.abort();
  page = new AbortController();
  const el = viewExamPart(exam, examFormat.parts.find((p) => p.id === id), { signal: page.signal });
  document.body.replaceChildren(el);
  return el;
};
const press = (el, name) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(name)).click();

describe('mock exam', () => {
  beforeAll(() => { window.scrollTo = () => {}; });
  beforeEach(() => {
    P.resetProgress();
    window.confirm = () => true;
    spoken.length = 0;
  });
  afterEach(() => { page?.abort(); page = null; vi.useRealTimers(); });

  it('the overview names every official exam with a link, and says that ours is not official', () => {
    const el = viewExamHub();
    for (const o of examFormat.official) {
      expect(el.textContent).toContain(o.name);
      for (const l of o.links) expect(el.querySelector(`a[href="${l.url}"]`)).not.toBeNull();
    }
    expect(el.textContent).toContain('geen officieel examen');
    expect(viewExam(exams[0]).querySelectorAll('.exam-parts li')).toHaveLength(examFormat.parts.length);
  });

  it('points to the exams at the end of a level only', () => {
    expect(examNotice({ chapter: examFormat.notice.chapters[0] })).not.toBeNull();
    expect(examNotice({ exercise: examFormat.notice.exercises[0] })).not.toBeNull();
    expect(examNotice({ chapter: -1 })).toBeNull();
  });

  for (const exam of exams) for (const part of examFormat.parts) {
    it(`${exam.id}/${part.id}: start, hand in, result`, () => {
      const el = open(exam, part.id);
      press(el, 'Zonder tijd');
      expect(el.textContent).not.toContain('Goed antwoord');
      expect(el.querySelector('details.model')).toBeNull();
      const content = exam.parts[part.id];
      if (Array.isArray(content)) {
        expect(el.querySelectorAll('article.item')).toHaveLength(itemsOf(content).length);
        // Everything right gives the full score.
        for (const { item } of itemsOf(content)) {
          const card = el.querySelector(`[data-id="${item.id}"]`);
          if (item.type === 'gap') card.querySelectorAll('input').forEach((f, i) => { f.value = item.gaps[i].answers[0].replace(/[[\]]/g, '').replace(/\{([^|}]*)[^}]*\}/g, '$1'); f.dispatchEvent(new Event('input', { bubbles: true })); });
          else {
            const radio = card.querySelector(`input[value="${item.answer}"]`);
            radio.checked = true;
            radio.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        press(el, 'Inleveren');
        expect(el.querySelector('h2').textContent).toBe(`Uitslag: ${P.getExam(`${exam.id}/${part.id}`).total} van ${P.getExam(`${exam.id}/${part.id}`).total} punten`);
        expect(el.textContent).toContain('Alles goed');
      } else {
        press(el, 'Inleveren');
        expect(el.textContent).toContain(examFormat.tips[0]);
        expect(el.querySelector('input[type=checkbox]')).toBeNull(); // the learner does not judge their own work
        expect(P.getExam(`${exam.id}/${part.id}`)).toMatchObject({ words: 0, timed: expect.any(Boolean) });
        expect(P.getExam(`${exam.id}/${part.id}`).score).toBeUndefined();
      }
      expect(el.textContent).not.toMatch(/undefined|\[object|null/);
    });
  }

  it('shows the own wrong answer next to the right one, with advice that links to a chapter', () => {
    const el = open(exams[0], 'lasa');
    press(el, 'Zonder tijd');
    const { item } = itemsOf(exams[0].parts.lasa)[0];
    const radio = el.querySelector(`[data-id="${item.id}"] input[value="${!item.answer}"]`);
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    press(el, 'Inleveren');
    const card = el.querySelector(`[data-id="${item.id}"]`);
    expect(card.textContent).toContain('Niet goed.');
    expect(card.querySelector(`input[value="${!item.answer}"]`).checked).toBe(true);
    expect(card.querySelector(`input[value="${item.answer}"]`).parentElement.classList.contains('ok')).toBe(true);
    expect(el.textContent).toContain('Niet beantwoord.');
    expect(el.querySelector('.exam-advice a').getAttribute('href')).toMatch(/^#\/k\/\d+\/o\//);
    press(el, 'Opnieuw');
    expect(el.textContent).toContain('Je laatste uitslag');
  });

  it('does not hand in when the learner changes their mind', () => {
    window.confirm = () => false;
    const el = open(exams[0], 'sprak');
    press(el, 'Start met tijd');
    press(el, 'Inleveren');
    expect(getRun(`${exams[0].id}/sprak`).doneAt).toBeUndefined();
  });

  it('keeps answers and time after leaving, announces the time, and hands in when it runs out', () => {
    vi.useFakeTimers();
    let el = open(exams[0], 'sprak');
    press(el, 'Start met tijd');
    const field = el.querySelector('input[type="text"]');
    field.value = 'anställda';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(60000);
    page.abort();
    vi.advanceTimersByTime(3600000);
    el = open(exams[0], 'sprak');
    expect(el.querySelector('input[type="text"]').value).toBe('anställda');
    expect(el.querySelector('[role="timer"]').textContent).toBe('Nog 19:00');
    vi.advanceTimersByTime(9 * 60000);
    expect(el.querySelector('.exam-bar [role="status"]').textContent).toBe('Nog 10 minuten.');
    vi.advanceTimersByTime(10 * 60000 + 1000);
    expect(el.textContent).toContain('De tijd is om');
    expect(P.getExam(`${exams[0].id}/sprak`)).toMatchObject({ score: 1, timed: true });
  });

  it('wiping the progress wipes a part in progress', () => {
    press(open(exams[0], 'sprak'), 'Start met tijd');
    P.resetProgress();
    page.abort();
    expect(getRun(`${exams[0].id}/sprak`)).toBeNull();
  });
});

describe('sound of the mock exam', () => {
  it('reads a dialogue line by line without the names, and only as often as allowed', async () => {
    const played = [];
    const el = examAudio({ lines: ['Per: Hej!', 'Lisa: Hej på dig!'] }, { label: 'Fragment 1', limit: 1, onPlayed: (n) => played.push(n), pause: 0 });
    const button = el.querySelector('button');
    button.click();
    await vi.waitFor(() => expect(played).toEqual([1]));
    expect(spoken.map((u) => u.text)).toEqual(['Hej!', 'Hej på dig!']);
    expect(spoken[0].pitch).not.toBe(spoken[1].pitch);
    expect(button.disabled).toBe(true);
    expect(el.textContent).toContain('Je hebt dit gehoord.');
  });

  it('a stop straight away does not count', () => {
    const played = [];
    const el = examAudio({ say: 'Hej.' }, { label: 'Start', limit: 2, onPlayed: (n) => played.push(n) });
    el.querySelector('button').click();
    el.querySelector('button').click();
    expect(played).toEqual([]);
    expect(el.textContent).toContain('Nog 2 keer te horen.');
  });
});
