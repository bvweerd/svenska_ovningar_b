// @vitest-environment happy-dom
// Uitslag van een oefening: een tabel met één fout vakje staat onder „Bijna goed”, niet als fout (issue #39).
import { describe, it, expect } from 'vitest';
import { missedList } from '../src/ui/shared.js';
import { itemSummary } from '../src/platform/analytics.js';

const table = { type: 'table', columns: ['Infinitief', 'Presens', 'Preteritum'], rows: [['prata', 'pratar', { answers: ['pratade'] }], ['köpa', 'köper', { answers: ['köpte'] }]] };

describe('missedList', () => {
  it('zet een deels goede vraag onder „Bijna goed” met het deel dat goed was', () => {
    const el = missedList([{ item: table, share: 6 / 7 }]);
    const heads = [...el.querySelectorAll('h3')].map((x) => x.textContent);
    expect(heads).toEqual(['Bijna goed']);
    expect(el.textContent).toContain('prata, köpa');
    expect(el.textContent).toContain('(86% goed)');
  });
  it('houdt een helemaal foute vraag onder „niet meteen goed”', () => {
    const el = missedList([{ item: { type: 'translate', prompt: 'Hallo.' } }, { item: table, share: 0.5 }]);
    const heads = [...el.querySelectorAll('h3')].map((x) => x.textContent);
    expect(heads).toEqual(['Deze ging nog niet meteen goed', 'Bijna goed']);
  });
  it('noemt bij een tabel alleen de vakjes die fout waren (issue #58)', () => {
    const one = { type: 'table', columns: ['Getal', 'Rangtelwoord'], rows: [['1', { answers: ['första'] }], ['6', { answers: ['sjätte'] }], ['12', { answers: ['tolfte'] }]] };
    const el = missedList([{ item: one, share: 1 / 3, fields: [true, false, false] }]);
    expect(el.querySelector('li').textContent).toBe('6, 12 (33% goed)');
  });
  it('noemt de kolom erbij als een rij meer vakjes heeft', () => {
    const two = { type: 'table', columns: ['Infinitief', 'Presens', 'Preteritum'], rows: [['köpa', { answers: ['köper'] }, { answers: ['köpte'] }], ['säga', { answers: ['säger'] }, { answers: ['sa'] }]] };
    const el = missedList([{ item: two, share: 0.75, fields: [true, false, true, true] }]);
    expect(el.querySelector('li').textContent).toBe('köpa (Preteritum) (75% goed)');
  });
  it('geeft niets zonder fouten', () => expect(missedList([])).toBeNull());
});

describe('itemSummary van een tabel', () => {
  it('noemt de eerste kolom in plaats van „table”', () => expect(itemSummary(table)).toBe('prata, köpa'));
});
