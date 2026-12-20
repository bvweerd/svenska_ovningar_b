// @vitest-environment happy-dom
// Anonieme telling van nieuwe browsers: één keer per browser, en nooit bij wie meten uitzette.
import { describe, it, expect, beforeEach } from 'vitest';
import './helpers/external-scripts.js';
import { trackFirstVisit, trackDaily, setOptOut, pagePath } from '../src/platform/analytics.js';
import { dueBucket } from '../src/ui/views/practice/daily.js';

const NOW = new Date('2026-11-26T12:00:00Z');

beforeEach(() => localStorage.clear());

describe('trackFirstVisit', () => {
  it('telt een nieuwe browser één keer, met de maand', () => {
    expect(trackFirstVisit(false, NOW)).toBe('nieuw/2026-11');
    expect(trackFirstVisit(false, NOW)).toBeNull();
  });

  it('telt een browser die de site al gebruikte apart', () => {
    expect(trackFirstVisit(true, NOW)).toBe('nieuw/al-bezig');
  });

  it('telt niet bij wie meten uitzette, en later aanzetten telt dan als bestaande browser', () => {
    localStorage.setItem('svensk-ovningar:analytics-opt-out', '1');
    expect(trackFirstVisit(false, NOW)).toBeNull();
    setOptOut(false);
    expect(trackFirstVisit(true, NOW)).toBe('nieuw/al-bezig');
  });
});

describe('trackDaily (herhaling: hoeveel klaar bij openen)', () => {
  it('één keer per dag per browser', () => {
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/1-20', NOW)).toBe('herhaling/klaar-bij-openen/1-20');
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/0', NOW)).toBeNull();
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/0', new Date('2026-11-27T12:00:00Z'))).toBe('herhaling/klaar-bij-openen/0');
  });

  it('niet bij wie meten uitzette', () => {
    localStorage.setItem('svensk-ovningar:analytics-opt-out', '1');
    expect(trackDaily('herhaling', 'herhaling/klaar-bij-openen/0', NOW)).toBeNull();
  });

  it('groepjes', () => {
    expect([0, 1, 20, 21, 60, 61, 120, 121, 900].map(dueBucket)).toEqual(['0', '1-20', '1-20', '21-60', '21-60', '61-120', '61-120', 'meer-dan-120', 'meer-dan-120']);
  });
});

describe('pagePath', () => {
  it('stuurt nooit een koppelcode mee', () => {
    expect(pagePath('/koppel/abcd-efgh-jkmn-pqrs')).toBe('/koppel');
    expect(pagePath('/koppel')).toBe('/koppel');
    expect(pagePath('/k/1/o/presens')).toBe('/k/1/o/presens');
  });
});
