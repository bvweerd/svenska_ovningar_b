// @vitest-environment happy-dom
// Result of an exercise: a table with one wrong cell is under „Bijna goed”, not listed as wrong (issue #39).
import { describe, it, expect } from 'vitest';
import { missedList } from '../src/ui/shared.js';
import { itemSummary } from '../src/platform/analytics.js';

const table = { type: 'table', columns: ['Infinitief', 'Presens', 'Preteritum'], rows: [['prata', 'pratar', { answers: ['pratade'] }], ['köpa', 'köper', { answers: ['köpte'] }]] };

describe('missedList', () => {
  it('puts a partly right question under „Bijna goed” with the part that was right', () => {
    const el = missedList([{ item: table, share: 6 / 7 }]);
    const heads = [...el.querySelectorAll('h3')].map((x) => x.textContent);
    expect(heads).toEqual(['Bijna goed']);
    expect(el.textContent).toContain('prata, köpa');
    expect(el.textContent).toContain('(86% goed)');
  });
  it('keeps a completely wrong question under „niet meteen goed”', () => {
    const el = missedList([{ item: { type: 'translate', prompt: 'Hallo.' } }, { item: table, share: 0.5 }]);
    const heads = [...el.querySelectorAll('h3')].map((x) => x.textContent);
    expect(heads).toEqual(['Deze ging nog niet meteen goed', 'Bijna goed']);
  });
  it('names only the wrong cells of a table (issue #58)', () => {
    const one = { type: 'table', columns: ['Getal', 'Rangtelwoord'], rows: [['1', { answers: ['första'] }], ['6', { answers: ['sjätte'] }], ['12', { answers: ['tolfte'] }]] };
    const el = missedList([{ item: one, share: 1 / 3, fields: [true, false, false] }]);
    expect(el.querySelector('li').textContent).toBe('6, 12 (33% goed)');
  });
  it('names the column too when a row has more cells', () => {
    const two = { type: 'table', columns: ['Infinitief', 'Presens', 'Preteritum'], rows: [['köpa', { answers: ['köper'] }, { answers: ['köpte'] }], ['säga', { answers: ['säger'] }, { answers: ['sa'] }]] };
    const el = missedList([{ item: two, share: 0.75, fields: [true, false, true, true] }]);
    expect(el.querySelector('li').textContent).toBe('köpa (Preteritum) (75% goed)');
  });
  it('gives nothing without mistakes', () => expect(missedList([])).toBeNull());
});

describe('itemSummary of a table', () => {
  it('names the first column instead of "table"', () => expect(itemSummary(table)).toBe('prata, köpa'));
});
