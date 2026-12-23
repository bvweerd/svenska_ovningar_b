// Reading aloud with the speech function of the browser (Web Speech API, speechSynthesis).
// No sound files of our own: the quality depends on the Swedish voices on the device.
// Preferences (voice, rate, pitch) are saved and synchronized with the progress;
// main.js passes in the functions for that (usePrefs), so that this module knows nothing about the progress.
let prefs = { get: (_k, fallback) => fallback, set: () => {} };
export function usePrefs(get, set) {
  prefs = { get, set };
}
const getPref = (k, fallback) => prefs.get(k, fallback);
const setPref = (k, v) => prefs.set(k, v);

const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined);

export const speechSupported = () => !!synth() && typeof window.SpeechSynthesisUtterance === 'function';

const isSwedish = (v) => /^sv([-_]|$)/i.test(v.lang ?? '');

let voicesCache = [];
let voicesReady = false; // the list has been loaded (or we have waited long enough)
const listeners = new Set();

function loadVoices() {
  const s = synth();
  if (!s) return [];
  const all = s.getVoices() ?? [];
  if (all.length) {
    voicesCache = all;
    voicesReady = true;
  }
  return voicesCache;
}

/** Phone or tablet: the browser there often reads Swedish aloud without a voice in the list. */
export function isMobileDevice(ua = globalThis.navigator?.userAgent ?? '', platform = globalThis.navigator?.platform ?? '', touch = globalThis.navigator?.maxTouchPoints ?? 0) {
  return /Android|iPhone|iPad|iPod/.test(ua) || (/Mac/.test(platform) && touch > 1);
}

/**
 * Should the extra listening buttons go? Only if it is certain that there is no Swedish voice:
 * the list has been loaded, it has no Swedish voice and it is not a phone or tablet.
 * Otherwise a Dutch or English voice reads the Swedish aloud, with the wrong pronunciation.
 */
export function noSwedishVoice({ ready = voicesReady, voices = voicesCache, mobile = isMobileDevice(), supported = speechSupported() } = {}) {
  // If the browser cannot read aloud at all, there are no buttons (status 'unsupported').
  return supported && ready && !mobile && !voices.some(isSwedish);
}

/** Sets the class no-sv-voice on <html>; the CSS uses it to hide the extra buttons (see styles.css). */
function updateVoiceClass() {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('no-sv-voice', noSwedishVoice());
}

if (speechSupported()) {
  loadVoices();
  updateVoiceClass();
  // Chrome and Firefox load the voices only later.
  synth().addEventListener?.('voiceschanged', () => {
    loadVoices();
    voicesReady = true;
    updateVoiceClass();
    listeners.forEach((fn) => fn());
  });
  // If voiceschanged never comes (some browsers without voices), decide after a short wait.
  setTimeout(() => {
    loadVoices();
    voicesReady = true;
    updateVoiceClass();
  }, 2000);
}

/** Calls fn when the list of voices changes. Returns a function to unsubscribe. */
export function onVoicesChanged(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}


/** Higher score = probably a better voice. */
export function voiceScore(v) {
  let s = 0;
  if (/^sv[-_]SE$/i.test(v.lang)) s += 4;
  if (/natural|neural|online|premium|enhanced|förbättrad|wavenet/i.test(v.name)) s += 3;
  if (/google|microsoft|siri|alva|klara|oskar|sofie|mattias|hillevi/i.test(v.name)) s += 1;
  if (/espeak|compact|eloquence/i.test(v.name)) s -= 3;
  return s;
}

// The Web Speech API does not say whether a voice is male or female; we recognise known names.
const FEMALE = /alva|klara|sofie|hillevi|astrid|elin|ingrid|karin|female|kvinna|kvinnlig|woman/i;
const MALE = /oskar|mattias|bengt|erik|mansröst|\bmale\b|\bman\b/i;

/** 'v' (female), 'm' (male) or null (unknown). */
export function voiceGender(v) {
  if (FEMALE.test(v.name)) return 'v';
  if (MALE.test(v.name)) return 'm';
  return null;
}

export function swedishVoices() {
  return loadVoices().filter(isSwedish).sort((a, b) => voiceScore(b) - voiceScore(a));
}

export function chosenVoice() {
  const voices = swedishVoices();
  const wanted = getPref('voice', null);
  return voices.find((v) => v.voiceURI === wanted || v.name === wanted) ?? voices[0] ?? null;
}

export const setVoice = (v) => setPref('voice', v ? v.voiceURI || v.name : null);
export const getRate = () => getPref('rate', 0.9);
export const setRate = (r) => setPref('rate', r);
export const getPitch = () => getPref('pitch', 1);
export const setPitch = (p) => setPref('pitch', p);

/** Chooses the best voice of a gender. Returns the voice, or null if there is none. */
export function chooseGender(g) {
  const v = swedishVoices().find((x) => voiceGender(x) === g) ?? null;
  if (v) setVoice(v);
  return v;
}

/**
 * Status for the user:
 *  'ok'          Swedish voice found
 *  'no-voice'    speech works, but no Swedish voice (the browser tries anyway with lang=sv-SE)
 *  'unsupported' this browser cannot read aloud
 */
export function speechStatus() {
  if (!speechSupported()) return 'unsupported';
  return swedishVoices().length ? 'ok' : 'no-voice';
}

/** Split long texts into sentences: Chrome sometimes cuts off long utterances halfway. */
export function splitSentences(text) {
  const clean = String(text)
    .replace(/\*\*|__|\*|_|~~/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/^[-–]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  const parts = clean.match(/[^.!?…]+[.!?…]+["”»)]*|[^.!?…]+$/g) ?? [clean];
  const out = [];
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    if (p.length <= 200) out.push(p);
    else out.push(...p.split(/(?<=[,;:])\s+/));
  }
  return out;
}

let current = null; // { id, onEnd }
let token = 0;

export function stop() {
  token++;
  const prev = current;
  current = null;
  synth()?.cancel();
  prev?.onEnd?.();
}

export const isSpeaking = (id) => current?.id === id;

/**
 * Reads Swedish text aloud. Returns a Promise that resolves when everything has been read (or stopped).
 * opts: { rate, pitch, voice, id, onEnd, onSentence(i) }
 */
export function speak(text, opts = {}) {
  if (!speechSupported()) return Promise.resolve(false);
  stop();
  const s = synth();
  const my = ++token;
  const sentences = splitSentences(text);
  const voice = opts.voice ?? chosenVoice();
  const rate = opts.rate ?? getRate();
  current = { id: opts.id ?? text, onEnd: opts.onEnd };
  return new Promise((resolve) => {
    let i = 0;
    const done = (ok) => {
      if (my === token) {
        const c = current;
        current = null;
        c?.onEnd?.();
      }
      resolve(ok);
    };
    const next = () => {
      if (my !== token) return resolve(false);
      if (i >= sentences.length) return done(true);
      const u = new SpeechSynthesisUtterance(sentences[i]);
      u.lang = voice?.lang ?? 'sv-SE';
      if (voice) u.voice = voice;
      u.rate = rate;
      u.pitch = opts.pitch ?? getPitch();
      opts.onSentence?.(i);
      u.onend = () => { i++; next(); };
      u.onerror = (e) => {
        if (e.error === 'interrupted' || e.error === 'canceled') return resolve(false);
        done(false);
      };
      s.speak(u);
    };
    // Safari and Chrome sometimes end up in a paused state.
    if (s.paused) s.resume();
    next();
  });
}
