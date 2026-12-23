// The sound of a listening block in the mock exam: read aloud by the voice of the browser, a dialogue line by line with
// another voice or pitch per speaker. With time the number of times is limited, as in the real exam.
import { h, fill } from '../dom.js';
import { speak, stop, isSpeaking, speechStatus, noSwedishVoice, swedishVoices, chosenVoice, getPitch } from '../../platform/speech.js';
import { splitLine } from '../../core/exam/exam.js';
import { plural } from '../shared.js';

const PITCHES = [1.1, 0.8, 1.35];
/** Stopped sooner than this: it does not count as heard (wrong button, no sound). */
const HEARD_MS = 3000;

/** The text of the sound: running text, or a list of lines with the speaker. */
export function transcript(block) {
  if (block.say) return h('p', { lang: 'sv' }, block.say);
  return h('div', { lang: 'sv' }, block.lines.map(splitLine).map(({ name, text }) => h('p', { class: 'exam-line' }, h('strong', {}, `${name}: `), text)));
}

/** What to say: [{ text, name?, voice?, pitch? }]. The speakers get the voices in turn; with one voice only the pitch differs. */
function script(block) {
  if (block.say) return [{ text: block.say }];
  const lines = block.lines.map(splitLine);
  const names = [...new Set(lines.map((l) => l.name))];
  const own = chosenVoice();
  const voices = own ? [own, ...swedishVoices().filter((v) => v.voiceURI !== own.voiceURI)].slice(0, names.length) : [];
  return lines.map(({ name, text }) => {
    const i = names.indexOf(name);
    return { name, text, voice: voices[i % voices.length], pitch: voices.length >= names.length ? getPitch() : PITCHES[i % PITCHES.length] };
  });
}

/**
 * @param opts { label, limit: number of times or null, played, onPlayed(), onRead(), pause? }
 */
export function examAudio(block, { label, limit, played = 0, onPlayed, onRead, pause = 400 }) {
  const status = h('span', { class: 'muted small', role: 'status' });
  const now = h('span', { class: 'exam-speaker', lang: 'sv' });
  const id = {};
  let running = null; // the round that is playing
  const left = () => (limit === null ? Infinity : limit - played);
  const button = h('button', { type: 'button', class: 'speak-btn big', onclick: () => (running ? halt() : play()) });
  const draw = (message) => {
    button.textContent = running ? '■ Stop' : `▶ ${label}`;
    button.disabled = !running && left() <= 0;
    now.textContent = '';
    status.textContent = message ?? (limit === null ? '' : left() > 0 ? `Nog ${plural(left(), 'keer', 'keer')} te horen.` : 'Je hebt dit gehoord.');
  };
  const count = () => { played++; onPlayed?.(played); };
  function halt() {
    const { since } = running;
    running = null;
    stop();
    if (Date.now() - since > HEARD_MS) count();
    draw();
  }
  async function play() {
    const me = { since: Date.now() };
    running = me;
    draw('');
    for (const line of script(block)) {
      now.textContent = line.name ? `${line.name} …` : '';
      const ok = await speak(line.text, { id, voice: line.voice, pitch: line.pitch });
      if (running !== me) return; // stopped with the button
      if (!ok) {
        // Another sound took over, or the voice failed. Only the second is worth a message.
        running = null;
        if (Date.now() - me.since > HEARD_MS) count();
        return draw(isSpeaking(id) ? '' : 'Het voorlezen is gestopt.');
      }
      if (block.lines) await new Promise((r) => setTimeout(r, pause));
      if (running !== me) return;
    }
    running = null;
    count();
    draw();
  }
  draw();
  const state = speechStatus();
  // Without a Swedish voice the sound is no use: then the text may be read, and the result says so.
  const text = state === 'unsupported' || noSwedishVoice()
    ? h('details', { class: 'passage-toggle', ontoggle: (e) => e.target.open && onRead?.() },
        h('summary', {}, 'Geen Zweedse stem gevonden: lees de tekst'), transcript(block),
        h('p', { class: 'muted small' }, h('a', { href: '#/luisteren' }, 'Luisteren instellen')))
    : null;
  const box = h('div', { class: 'exam-audio' });
  fill(box, state === 'unsupported' ? null : h('div', { class: 'passage-controls' }, button, now, status), text);
  return box;
}
