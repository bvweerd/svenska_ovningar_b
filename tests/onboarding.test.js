import { describe, it, expect } from 'vitest';
import { installAdvice, showIntro } from '../src/ui/onboarding.js';

const base = { standalone: false, touch: true, canPrompt: false, ios: false, used: true, visits: 1, hint: null, now: 1000 };

describe('installation advice', () => {
  it('not in the app itself and not on a computer', () => {
    expect(installAdvice({ ...base, standalone: true })).toBe(null);
    expect(installAdvice({ ...base, touch: false })).toBe(null);
  });
  it('only after an answered question or a second visit', () => {
    expect(installAdvice({ ...base, used: false, visits: 1 })).toBe(null);
    expect(installAdvice({ ...base, used: false, visits: 2 })).toBe('android');
    expect(installAdvice({ ...base, used: true, visits: 1 })).toBe('android');
  });
  it('a button when the browser can install, otherwise steps for iOS or Android', () => {
    expect(installAdvice({ ...base, canPrompt: true })).toBe('prompt');
    expect(installAdvice({ ...base, ios: true })).toBe('ios');
  });
  it('„Niet nu” waits until the date, „Niet meer tonen” is for good', () => {
    expect(installAdvice({ ...base, hint: { until: 2000 } })).toBe(null);
    expect(installAdvice({ ...base, hint: { until: 500 } })).toBe('android');
    expect(installAdvice({ ...base, hint: { never: true } })).toBe(null);
  });
});

describe('Zo werkt het', () => {
  it('until you close it or have done something', () => {
    expect(showIntro({ introDone: false, used: false })).toBe(true);
    expect(showIntro({ introDone: true, used: false })).toBe(false);
    expect(showIntro({ introDone: false, used: true })).toBe(false);
  });
});
