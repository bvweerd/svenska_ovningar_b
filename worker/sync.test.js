import { describe, it, expect } from 'vitest';
import { handle } from './src/index.js';

/** Nep-D1 die precies de drie query's van sync.js begrijpt. */
function fakeDb() {
  const rows = new Map();
  const db = {
    rows,
    prepare(sql) {
      return {
        bind: (...args) => ({
          async first() {
            const [id, site] = args;
            return rows.get(`${id}|${site}`) ?? null;
          },
          async run() {
            if (sql.startsWith('INSERT')) {
              const [id, site, data, updated] = args;
              const k = `${id}|${site}`;
              if (rows.has(k)) return { meta: { changes: 0 } };
              rows.set(k, { rev: 1, data, updated });
              return { meta: { changes: 1 } };
            }
            const [data, updated, id, site, rev] = args;
            const row = rows.get(`${id}|${site}`);
            if (!row || row.rev !== rev) return { meta: { changes: 0 } };
            rows.set(`${id}|${site}`, { rev: rev + 1, data, updated });
            return { meta: { changes: 1 } };
          },
        }),
      };
    },
  };
  return db;
}

const CODE = 'abcd-efgh-jkmn-pq12';
const env = (db = fakeDb()) => ({ ALLOWED_ORIGINS: 'https://bvweerd.github.io', SYNC_SITES: 'svensk-ovningar,svensk-ovningar-b', DB: db });
const req = (method, { code = CODE, site = 'svensk-ovningar-b', since, body, origin = 'https://bvweerd.github.io' } = {}) =>
  new Request(`https://worker.example/sync/${code}?site=${site}${since !== undefined ? `&since=${since}` : ''}`, {
    method,
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const data = (n) => ({ v: 2, items: { [`1/a/${n}`]: { s: 'good', at: n } }, ex: {} });

describe('synchronisatie in de Worker', () => {
  it('slaat op, geeft terug en verhoogt het volgnummer', async () => {
    const e = env();
    let r = await handle(req('GET'), e);
    expect(await r.json()).toEqual({ ok: true, rev: 0, gzip: true });
    r = await handle(req('PUT', { body: { rev: 0, data: data(1) } }), e);
    expect(await r.json()).toEqual({ ok: true, rev: 1, gzip: true });
    r = await handle(req('GET'), e);
    expect(await r.json()).toEqual({ ok: true, rev: 1, data: data(1), gzip: true });
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('https://bvweerd.github.io');
    r = await handle(req('GET', { since: 1 }), e);
    expect(await r.json()).toEqual({ ok: true, rev: 1, gzip: true });
    r = await handle(req('PUT', { body: { rev: 1, data: data(2) } }), e);
    expect(await r.json()).toEqual({ ok: true, rev: 2, gzip: true });
  });

  it('geeft bij een verouderd volgnummer de huidige stand terug', async () => {
    const e = env();
    await handle(req('PUT', { body: { rev: 0, data: data(1) } }), e);
    let r = await handle(req('PUT', { body: { rev: 0, data: data(9) } }), e);
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ rev: 1, data: data(1) });
    await handle(req('PUT', { body: { rev: 1, data: data(2) } }), e);
    r = await handle(req('PUT', { body: { rev: 1, data: data(3) } }), e);
    expect(r.status).toBe(409);
    expect((await r.json()).rev).toBe(2);
  });

  it('bewaart de code niet zelf, en houdt sites en codes uit elkaar', async () => {
    const e = env();
    await handle(req('PUT', { body: { rev: 0, data: data(1) } }), e);
    expect([...e.DB.rows.keys()].join()).not.toContain('abcd');
    expect(await (await handle(req('GET', { site: 'svensk-ovningar' }), e)).json()).toEqual({ ok: true, rev: 0, gzip: true });
    expect(await (await handle(req('GET', { code: 'abcdefghjkmnpq13' }), e)).json()).toEqual({ ok: true, rev: 0, gzip: true });
    // Hoofdletters en streepjes maken niet uit.
    expect((await (await handle(req('GET', { code: 'ABCDEFGHJKMNPQ12' }), e)).json()).rev).toBe(1);
  });

  it('weigert foute codes, sites, gegevens en origins', async () => {
    const e = env();
    expect((await handle(req('GET', { code: 'kort' }), e)).status).toBe(400);
    expect((await handle(req('GET', { code: 'abcdefghijklmnop' }), e)).status).toBe(400); // i en l horen niet in het alfabet
    expect((await handle(req('GET', { site: 'andere' }), e)).status).toBe(400);
    expect((await handle(req('PUT', { body: { rev: 0, data: { v: 1 } } }), e)).status).toBe(400);
    expect((await handle(req('PUT', { body: { rev: -1, data: data(1) } }), e)).status).toBe(400);
    expect((await handle(req('DELETE'), e)).status).toBe(405);
    expect((await handle(req('GET', { origin: 'https://kwaad.example' }), e)).status).toBe(403);
    const big = { ...data(1), pad: 'x'.repeat(5_000_001) };
    expect((await handle(req('PUT', { body: { rev: 0, data: big } }), e)).status).toBe(413);
  });

  it('neemt gezipte voortgang aan, bewaart gezipt en leest ook oude JSON-rijen (gzip)', async () => {
    const e = env();
    const zip = async (obj) => new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    const put = async (body) => new Request(`https://worker.example/sync/${CODE}?site=svensk-ovningar-b`, {
      method: 'PUT', headers: { Origin: 'https://bvweerd.github.io', 'Content-Type': 'application/gzip' }, body: await zip(body),
    });
    // Groot maar goed in te pakken: ruim boven de oude grens van 1 MB.
    const many = { v: 2, ex: {}, items: Object.fromEntries(Array.from({ length: 20000 }, (_, i) => [`3/woorden/${i}`, { s: 'good', at: 1797000000000 + i, h: 'ab12c' }])) };
    expect(JSON.stringify(many).length).toBeGreaterThan(1_000_000);
    let r = await handle(await put({ rev: 0, data: many }), e);
    expect(await r.json()).toEqual({ ok: true, rev: 1, gzip: true });
    const stored = [...e.DB.rows.values()][0].data;
    expect(stored.startsWith('gz1:')).toBe(true);
    expect(stored.length).toBeLessThan(JSON.stringify(many).length / 4);
    r = await handle(req('GET'), e);
    expect((await r.json()).data).toEqual(many);
    // Een rij van vóór de compressie (gewone JSON) blijft leesbaar.
    const k = [...e.DB.rows.keys()][0];
    e.DB.rows.set(k, { rev: 1, data: JSON.stringify(data(7)) });
    expect((await (await handle(req('GET'), e)).json()).data).toEqual(data(7));
    // Kapotte gzip: 400. Een klein bestand dat enorm uitpakt: 413.
    const bad = new Request(`https://worker.example/sync/${CODE}?site=svensk-ovningar-b`, { method: 'PUT', headers: { Origin: 'https://bvweerd.github.io', 'Content-Type': 'application/gzip' }, body: new Uint8Array([1, 2, 3]) });
    expect((await handle(bad, e)).status).toBe(400);
    const bomb = { rev: 1, data: { ...data(1), pad: ' '.repeat(6_000_000) } };
    expect((await handle(await put(bomb), e)).status).toBe(413);
  });

  it('answers a malformed code with 400 and CORS headers instead of failing', async () => {
    const r = await handle(req('GET', { code: '%E0%A4%A' }), env());
    expect(r.status).toBe(400);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('https://bvweerd.github.io');
  });

  it('zonder database: 503', async () => {
    const e = { ...env(), DB: undefined };
    expect((await handle(req('GET'), e)).status).toBe(503);
  });
});
