// @vitest-environment happy-dom
// Anonymous count of new browsers: once per browser, and never for people who turned measuring off.
import { describe, it, expect, beforeEach } from 'vitest';
import './helpers/external-scripts.js';
import { trackFirstVisit, trackDaily, setOptOut, pagePath } from '../src/platform/analytics.js';
import { dueBucket } from '../src/ui/views/practice/daily.js';

const NOW = new Date('2026-11-26T12:00:00Z');

beforeEach(() => localStorage.clear());

describe('trackFirstVisit', () => {
  it('counts a new browser once, with the month', () => {
    expect(trackFirstVisit(false, NOW)).toBe('nieuw/2026-11');
    expect(trackFirstVisit(false, NOW)).toBeNull();
  });

  it('counts a browser that already used the site separately', () => {
    expect(trackFirstVisit(true, NOW)).toBe('nieuw/al-bezig');
  });

  it('does not count people who turned measuring off, and turning it on later counts as an existing browser', () => {
    localStorage.setItem('svensk-ovningar:analytics-opt-out', '1');
    expect(trackFirstVisit(false, NOW)).toBeNull();
    setOptOut(false);
    expect(trackFirstVisit(true, NOW)).toBe('nieuw/al-bezig');
  });
});

describe('trackDaily (review: how many ready on opening)', () => {
  it('once per day per browser', () => {
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/1-20', NOW)).toBe('herhaling/klaar-bij-openen/1-20');
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/0', NOW)).toBeNull();
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/0', new Date('2026-11-27T12:00:00Z'))).toBe('herhaling/klaar-bij-openen/0');
  });

  it('not for people who turned measuring off', () => {
    localStorage.setItem('svensk-ovningar:analytics-opt-out', '1');
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/0', NOW)).toBeNull();
  });

  it('groups', () => {
    expect([0, 1, 20, 21, 60, 61, 120, 121, 900].map(dueBucket)).toEqual(['0', '1-20', '1-20', '21-60', '21-60', '61-120', '61-120', 'meer-dan-120', 'meer-dan-120']);
  });
});

describe('pagePath', () => {
  it('never sends a link code along', () => {
    expect(pagePath('/koppel/abcd-efgh-jkmn-pqrs')).toBe('/koppel');
    expect(pagePath('/koppel')).toBe('/koppel');
    expect(pagePath('/k/1/o/presens')).toBe('/k/1/o/presens');
  });
});
