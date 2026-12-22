import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../src/config.js', async (orig) => ({ ...(await orig()), SYNC_URL: 'https://worker.example/' }));

// Two devices = two localStorages; the module reads from the storage again on every call.
const devices = { a: new Map(), b: new Map() };
let store = devices.a;
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const P = await import('../src/app/progress.js');
const S = await import('../src/platform/sync.js');
S.bindProgress(P.progressSnapshot, P.mergeProgress);

/** Fake Worker with the same rules as worker/src/sync.js (revision number, 409 on a conflict). */
function fakeServer({ gzip = false } = {}) {
  const db = new Map();
  const calls = [];
  const types = [];
  const answer = (data, init) => Response.json(gzip ? { ...data, gzip: true } : data, init);
  const fetchImpl = vi.fn(async (url, opts = {}) => {
    const u = new URL(url);
    const key = `${u.pathname}|${u.searchParams.get('site')}`;
    const row = db.get(key);
    calls.push(opts.method ?? 'GET');
    if (!opts.method) {
      if (!row) return answer({ ok: true, rev: 0 });
      if (Number(u.searchParams.get('since')) === row.rev) return answer({ ok: true, rev: row.rev });
      return answer({ ok: true, rev: row.rev, data: JSON.parse(row.data) });
    }
    const type = opts.headers?.['Content-Type'];
    types.push(type);
    const text = type === 'application/gzip'
      ? await new Response(new Blob([opts.body]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
      : opts.body;
    const body = JSON.parse(text);
    if ((row?.rev ?? 0) !== body.rev) return answer({ ok: false, rev: row.rev, data: JSON.parse(row.data) }, { status: 409 });
    db.set(key, { rev: body.rev + 1, data: JSON.stringify(body.data) });
    return answer({ ok: true, rev: body.rev + 1 });
  });
  return { db, calls, types, fetchImpl };
}

const ex = { id: 'oef', items: [{ id: 'a', type: 'gap', gaps: [{ answers: ['x'] }] }, { id: 'b', type: 'gap', gaps: [{ answers: ['y'] }] }] };
// A new device starts empty (otherwise the store falls back on the progress in memory).
const on = (d) => {
  store = devices[d];
  if (!store.size) P.resetProgress();
};
const done = () => Object.keys(P.progressSnapshot().items).sort();

beforeEach(() => {
  devices.a.clear();
  devices.b.clear();
});

describe('synchronisation', () => {
  it('codes: make, normalise and show', () => {
    const c = S.newCode();
    expect(c).toMatch(/^[0-9abcdefghjkmnpqrstvwxyz]{16}$/);
    expect(S.normalizeCode(S.formatCode(c).toUpperCase())).toBe(c);
    expect(S.normalizeCode('ABCD EFGH JKMN PQOI')).toBe('abcdefghjkmnpq01');
    expect(S.normalizeCode('te kort')).toBe(null);
    expect(S.linkFor('abcdefghjkmnpq01', 'https://x.example/')).toBe('https://x.example/#/koppel/abcd-efgh-jkmn-pq01');
  });

  it('without a code nothing happens', async () => {
    const srv = fakeServer();
    expect(await S.syncNow({ fetchImpl: srv.fetchImpl })).toBe(null);
    expect(srv.fetchImpl).not.toHaveBeenCalled();
  });

  it('two devices exchange progress without losing anything', async () => {
    const srv = fakeServer();
    const code = S.newCode();
    on('a');
    S.setCode(code);
    P.recordItem(1, ex, 0, 'good');
    expect(await S.syncNow({ fetchImpl: srv.fetchImpl })).toEqual({ changed: false });

    on('b');
    S.setCode(code);
    P.recordItem(1, ex, 1, 'wrong');
    expect(await S.syncNow({ fetchImpl: srv.fetchImpl })).toEqual({ changed: true });
    expect(done()).toEqual(['1/oef/a', '1/oef/b']);

    on('a');
    expect(await S.syncNow({ fetchImpl: srv.fetchImpl })).toEqual({ changed: true });
    expect(done()).toEqual(['1/oef/a', '1/oef/b']);
    expect(S.lastSync()).toBeGreaterThan(0);
  });

  it('sends gzipped when the Worker says so, otherwise plain JSON', async () => {
    for (const gzip of [true, false]) {
      const srv = fakeServer({ gzip });
      const code = S.newCode();
      on('a');
      S.setCode(code);
      P.recordItem(1, ex, 0, 'good');
      await S.syncNow({ fetchImpl: srv.fetchImpl });
      expect(srv.types).toEqual([gzip ? 'application/gzip' : 'application/json']);
      on('b');
      S.setCode(code);
      await S.syncNow({ fetchImpl: srv.fetchImpl });
      expect(done()).toEqual(['1/oef/a']);
    }
  });

  it('on leaving without changes: no request', async () => {
    const srv = fakeServer();
    on('a');
    S.setCode(S.newCode());
    P.recordItem(1, ex, 0, 'good');
    await S.syncNow({ fetchImpl: srv.fetchImpl });
    srv.calls.length = 0;
    await S.syncNow({ fetchImpl: srv.fetchImpl, onlyIfChanged: true });
    expect(srv.calls).toEqual([]);
    // Nothing changed, but a normal sync: only fetch (without data), do not save.
    await S.syncNow({ fetchImpl: srv.fetchImpl });
    expect(srv.calls).toEqual(['GET']);
  });

  it('merges again when another device saved just before', async () => {
    const srv = fakeServer();
    const code = S.newCode();
    on('a');
    S.setCode(code);
    P.recordItem(1, ex, 0, 'good');
    const fromA = P.progressSnapshot();
    on('b');
    S.setCode(code);
    P.recordItem(1, ex, 1, 'good');
    // Between the fetch and the save of B, A saves: B gets a 409, merges and tries again.
    let raced = false;
    const racing = async (url, opts) => {
      if (opts?.method === 'PUT' && !raced) {
        raced = true;
        await srv.fetchImpl(url, { method: 'PUT', body: JSON.stringify({ rev: 0, data: fromA }) });
      }
      return srv.fetchImpl(url, opts);
    };
    expect(await S.syncNow({ fetchImpl: racing })).toEqual({ changed: true });
    expect(done()).toEqual(['1/oef/a', '1/oef/b']);
    expect(srv.calls).toEqual(['GET', 'PUT', 'PUT', 'PUT']);
    const saved = JSON.parse([...srv.db.values()][0].data);
    expect(Object.keys(saved.items).sort()).toEqual(['1/oef/a', '1/oef/b']);
  });
});
