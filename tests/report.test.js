import { describe, it, expect } from 'vitest';
import { reportPayload } from '../src/ui/components/report.js';
import { REPORT_REPO } from '../src/config.js';

// The Worker itself has its own tests: worker/index.test.js (only in the B1–B2 repo).
describe('reportPayload', () => {
  it('takes over the place of the question', () => {
    const item = { type: 'gap', text: 'a ___' };
    const p = reportPayload({ item, ref: { ch: 19, ex: { id: 'x', title: 'X' }, idx: 0 }, number: 4, message: ' fout ', answer: 'b', token: 't', page: 'p' });
    expect(p).toMatchObject({ repo: REPORT_REPO, message: 'fout', shownNumber: 4, chapter: 19, exercise: 'x', exerciseTitle: 'X', itemIndex: 0, itemId: null, itemType: 'gap', token: 't' });
    expect(JSON.parse(p.item)).toEqual(item);
  });
  it('passes on the question id', () => {
    const p = reportPayload({ item: { id: 'k7q2', type: 'gap' }, ref: { ch: 19, ex: { id: 'x', title: 'X' }, idx: 5 }, message: 'fout' });
    expect(p).toMatchObject({ itemId: 'k7q2', itemIndex: 5 });
  });
  it('also works without a place (quick rounds)', () => {
    const p = reportPayload({ item: { type: 'mc' }, message: 'x' });
    expect(p).toMatchObject({ chapter: null, exercise: null, itemIndex: null });
  });
});
