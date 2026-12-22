import { describe, it, expect, vi } from 'vitest';
import { buildIssue, handle, neutralize, pickRepo } from './src/index.js';

const env = {
  GITHUB_REPO: 'eigenaar/repo',
  ALLOWED_ORIGINS: 'https://bvweerd.github.io, http://localhost:5173',
  ISSUE_LABELS: 'melding',
  GITHUB_TOKEN: 'geheim',
  TURNSTILE_SECRET: 'ts-geheim',
};

const payload = {
  message: 'Ook vem som is hier goed.',
  answer: 'vem som',
  page: 'https://bvweerd.github.io/svenska_ovningar_b/#/k/19/o/gram-vem',
  chapter: 19,
  exercise: 'gram-vem',
  exerciseTitle: 'Vem som of vem?',
  itemIndex: 3,
  shownNumber: 2,
  itemType: 'gap',
  item: '{"type":"gap"}',
  token: 'tok',
};

const request = (body, { origin = 'https://bvweerd.github.io', method = 'POST' } = {}) =>
  new Request('https://worker.example/', {
    method,
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });

function fakeFetch({ human = true, githubOk = true } = {}) {
  return vi.fn(async (url) => {
    if (url.includes('turnstile')) return Response.json({ success: human, hostname: 'bvweerd.github.io' });
    return githubOk ? Response.json({ number: 42 }, { status: 201 }) : new Response('nee', { status: 401 });
  });
}

describe('buildIssue', () => {
  it('makes a title with chapter, exercise and item number', () => {
    const { title, body } = buildIssue(payload);
    expect(title).toBe('Melding H19 · Vem som of vem? · items[3]: Ook vem som is hier goed.');
    expect(body).toContain('> Ook vem som is hier goed.');
    expect(body).toContain('`gram-vem`');
    expect(body).toContain('`items[3]`, nr. 2 op het scherm');
  });

  it('mentions the item id in the title and the table', () => {
    const { title, body } = buildIssue({ ...payload, itemId: 'k7q2' });
    expect(title).toBe('Melding H19 · Vem som of vem? · id k7q2: Ook vem som is hier goed.');
    expect(body).toContain('id `k7q2`, `items[3]`, nr. 2 op het scherm');
    expect(body).toContain('vem som');
  });
  it('rejects an empty report', () => {
    expect(buildIssue({ ...payload, message: '  ' })).toBeNull();
    expect(buildIssue(null)).toBeNull();
  });
  it('pings nobody and lets no HTML through', () => {
    const { body } = buildIssue({ ...payload, message: 'Hoi @iemand <script>' });
    expect(body).not.toContain('@iemand');
    expect(body).not.toContain('<script>');
    expect(neutralize('@a')).toBe('@​a');
  });
  it('does not let backticks in the item escape', () => {
    const { body } = buildIssue({ ...payload, item: 'a ``` b' });
    expect(body).toContain('````json\na ``` b\n````');
  });
  it('shortens long texts', () => {
    const { title, body } = buildIssue({ ...payload, message: 'x'.repeat(5000) });
    expect(title.length).toBeLessThanOrEqual(250);
    expect(body.length).toBeLessThan(5000);
  });
});

describe('pickRepo', () => {
  const multi = { GITHUB_REPO: 'bvweerd/svenska_ovningar_b, bvweerd/svenska_ovningar' };
  it('chooses a repo from the list', () => {
    expect(pickRepo('bvweerd/svenska_ovningar', multi)).toBe('bvweerd/svenska_ovningar');
    expect(pickRepo('BVWEERD/Svenska_Ovningar', multi)).toBe('bvweerd/svenska_ovningar');
  });
  it('falls back to the first one for an unknown or empty repo', () => {
    expect(pickRepo('iemand/anders', multi)).toBe('bvweerd/svenska_ovningar_b');
    expect(pickRepo(undefined, multi)).toBe('bvweerd/svenska_ovningar_b');
    expect(pickRepo('x/y', { GITHUB_REPO: 'eigenaar/repo' })).toBe('eigenaar/repo');
  });
});

describe('handle', () => {
  it('creates the issue in the requested repo if that is allowed', async () => {
    const f = fakeFetch();
    await handle(request({ ...payload, repo: 'eigenaar/a' }), { ...env, GITHUB_REPO: 'eigenaar/repo,eigenaar/a' }, f);
    expect(f.mock.calls[1][0]).toBe('https://api.github.com/repos/eigenaar/a/issues');
  });

  it('creates an issue for a valid report', async () => {
    const f = fakeFetch();
    const res = await handle(request(payload), env, f);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, number: 42 });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://bvweerd.github.io');
    const [url, init] = f.mock.calls[1];
    expect(url).toBe('https://api.github.com/repos/eigenaar/repo/issues');
    expect(init.headers.Authorization).toBe('Bearer geheim');
    expect(JSON.parse(init.body).labels).toEqual(['melding']);
  });
  it('rejects an unknown origin without calling anything', async () => {
    const f = fakeFetch();
    const res = await handle(request(payload, { origin: 'https://evil.example' }), env, f);
    expect(res.status).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });
  it('answers the CORS preflight', async () => {
    const res = await handle(request(null, { method: 'OPTIONS' }), env, fakeFetch());
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });
  it('creates no issue if Turnstile says no', async () => {
    const f = fakeFetch({ human: false });
    const res = await handle(request(payload), env, f);
    expect(res.status).toBe(403);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('reports an error from GitHub', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await handle(request(payload), env, fakeFetch({ githubOk: false }));
    expect(res.status).toBe(502);
    spy.mockRestore();
  });
  it('rejects invalid JSON and empty reports', async () => {
    const bad = new Request('https://worker.example/', { method: 'POST', headers: { Origin: 'http://localhost:5173' }, body: '{' });
    expect((await handle(bad, env, fakeFetch())).status).toBe(400);
    expect((await handle(request({ ...payload, message: '' }), env, fakeFetch())).status).toBe(400);
  });
});

describe('hardening', () => {
  it('| and line breaks do not break the table', () => {
    const { body } = buildIssue({ ...payload, exerciseTitle: 'a | b', itemType: 'gap|x', page: 'https://x.example/#/a|b' });
    const rows = body.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| |'));
    for (const r of rows) expect(r.split('|').length, r).toBe(4);
  });
  it('a page with spaces or HTML is left out', () => {
    expect(buildIssue({ ...payload, page: 'https://x.example <img src=x>' }).body).not.toContain('<img');
  });
  it('TURNSTILE_HOSTNAMES rejects tokens from another hostname', async () => {
    const strict = { ...env, TURNSTILE_HOSTNAMES: 'andere.example' };
    expect((await handle(request(payload), strict, fakeFetch())).status).toBe(403);
    const ok = { ...env, TURNSTILE_HOSTNAMES: 'bvweerd.github.io' };
    expect((await handle(request(payload), ok, fakeFetch())).status).toBe(201);
  });
});
