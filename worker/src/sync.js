// Synchronization of progress between devices, stored in Cloudflare D1.
//
//   GET /sync/<code>?site=<site>[&since=<rev>]  → { ok, rev, data? }   (no data if rev === since; rev 0 = nothing yet)
//   PUT /sync/<code>?site=<site>   body { rev, data } → { ok, rev }  or 409 { ok: false, rev, data } if someone else
//                                   has saved in the meantime: then the site merges and tries again.
//                                   The body may be gzip (Content-Type: application/gzip) or plain JSON (older app).
// Every answer says gzip: true: then the app knows that it may send gzipped (the Worker is published separately
// from the site; an old Worker does not say it, and then the app keeps sending plain JSON).
//
// The sync code is the only key (no account). The database only holds a SHA-256 hash of the code, with the
// site, a revision number and the progress: gzipped and in base64 with the prefix gz1: (±5× smaller),
// or as JSON (rows from before the compression). Merging happens in the browser, not here.
//
// Settings:
//   DB          D1 binding (see wrangler.toml and migrations/)
//   SYNC_SITES  comma-separated storage prefixes of the sites, e.g. svensk-ovningar,svensk-ovningar-b

export const SYNC_LIMIT = 5_000_000; // characters of JSON per site (unpacked); everything done is ±1 MB
const STORED_LIMIT = 1_900_000; // characters in the database: D1 allows 2 MB per row
const GZ = 'gz1:';

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
const toBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Unpack with a limit: a small file that unpacks to something huge stops at limit characters (then null). */
async function gunzip(bytes, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += value;
    if (text.length > limit) {
      await reader.cancel();
      return null;
    }
  }
}

/** What is in the database, as an object (gzipped or old JSON). */
export async function decodeStored(stored) {
  return JSON.parse(stored.startsWith(GZ) ? await gunzip(fromBase64(stored.slice(GZ.length))) : stored);
}
export async function encodeStored(text) {
  return GZ + toBase64(await pipe(new TextEncoder().encode(text), new CompressionStream('gzip')));
}

/** A sync code: 16 characters from the Crockford alphabet (80 bits), with or without hyphens. */
export const CODE_RE = /^[0-9abcdefghjkmnpqrstvwxyz]{16}$/;

const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @param url    URL of the request (path /sync/<code>)
 * @param json   (status, data) → Response, with the CORS headers already in it
 */
export async function handleSync(request, env, url, json) {
  if (!env.DB) return json(503, { ok: false, error: 'sync uit' });
  const code = (url.pathname.split('/')[2] ?? '').toLowerCase().replace(/-/g, '');
  if (!CODE_RE.test(code)) return json(400, { ok: false, error: 'code' });
  const site = url.searchParams.get('site') ?? '';
  if (!list(env.SYNC_SITES).includes(site)) return json(400, { ok: false, error: 'site' });
  const id = await sha256(code);
  const current = () => env.DB.prepare('SELECT rev, data FROM progress WHERE id = ? AND site = ?').bind(id, site).first();

  const reply = (status, data) => json(status, { ...data, gzip: true });

  if (request.method === 'GET') {
    const row = await current();
    if (!row) return reply(200, { ok: true, rev: 0 });
    const since = Number(url.searchParams.get('since'));
    if (since === row.rev) return reply(200, { ok: true, rev: row.rev });
    return reply(200, { ok: true, rev: row.rev, data: await decodeStored(row.data) });
  }

  if (request.method !== 'PUT') return json(405, { ok: false, error: 'method' });
  let raw;
  if ((request.headers.get('Content-Type') ?? '').includes('gzip')) {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > STORED_LIMIT) return reply(413, { ok: false, error: 'te groot' });
    try {
      raw = await gunzip(bytes, SYNC_LIMIT + 100);
    } catch {
      return reply(400, { ok: false, error: 'gzip' });
    }
    if (raw === null) return reply(413, { ok: false, error: 'te groot' });
  } else {
    raw = await request.text();
    if (raw.length > SYNC_LIMIT + 100) return reply(413, { ok: false, error: 'te groot' });
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, error: 'json' });
  }
  const data = body?.data;
  if (!Number.isInteger(body?.rev) || body.rev < 0 || !data || typeof data !== 'object' || Array.isArray(data) || data.v !== 2) {
    return reply(400, { ok: false, error: 'data' });
  }
  const text = JSON.stringify(data);
  if (text.length > SYNC_LIMIT) return reply(413, { ok: false, error: 'te groot' });
  const stored = await encodeStored(text);
  if (stored.length > STORED_LIMIT) return reply(413, { ok: false, error: 'te groot' });

  const now = Date.now();
  const res = body.rev === 0
    ? await env.DB.prepare('INSERT INTO progress (id, site, rev, data, updated) VALUES (?, ?, 1, ?, ?) ON CONFLICT DO NOTHING')
      .bind(id, site, stored, now).run()
    : await env.DB.prepare('UPDATE progress SET rev = rev + 1, data = ?, updated = ? WHERE id = ? AND site = ? AND rev = ?')
      .bind(stored, now, id, site, body.rev).run();
  if (res.meta?.changes === 1) return reply(200, { ok: true, rev: body.rev + 1 });

  // Someone else was first: send back the current state.
  const row = await current();
  return reply(409, { ok: false, error: 'conflict', rev: row?.rev ?? 0, ...(row ? { data: await decodeStored(row.data) } : {}) });
}
