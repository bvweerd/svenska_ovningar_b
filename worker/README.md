# Cloudflare Worker: error reports and synchronisation

One Worker for both sites. **Publishing it is manual** (`npx wrangler deploy`); merging to `main` does not do it.

```
site ──POST /──────────▶ Worker ──▶ Turnstile (is this a human?) ──▶ GitHub API: issue
site ──GET/PUT /sync/…─▶ Worker ──▶ D1 database
```

## Error reports ("Fout gezien?")

The site sends the question (as JSON), the learner's answer, chapter and exercise; the learner needs no account. The
issue goes to the site's own repo (`REPORT_REPO` in `src/config.js`), and only to repos listed in `GITHUB_REPO`. The
GitHub token exists only as a secret in the Worker. Only origins in `ALLOWED_ORIGINS` are accepted, and an `@name` in a
report is made harmless. Without `REPORT_URL` and `TURNSTILE_SITEKEY` the site hides the button. `buildIssue()` in
`src/index.js` makes the text of the issue.

### Setting up (once)

1. **Label:** make a label `melding` in both repos; the token cannot make labels.
2. **GitHub token:** fine-grained, only `svenska_ovningar` and `svenska_ovningar_b`, only *Issues: Read and write*,
   with an expiry date and a reminder to renew it.
3. **Turnstile widget:** hostnames `bvweerd.github.io` and `localhost`, mode *Managed*. Gives a public sitekey and a
   secret key.
4. **Worker**, in `worker/`:
   ```bash
   npx wrangler login
   npx wrangler secret put GITHUB_TOKEN
   npx wrangler secret put TURNSTILE_SECRET
   npx wrangler deploy
   ```
5. **Sites:** in **both** repos, Settings → Secrets and variables → Actions → Variables: `REPORT_URL` (address of the
   Worker) and `TURNSTILE_SITEKEY`. Then run the workflow *Deploy to GitHub Pages* again.

Another site or repo: add it to `GITHUB_REPO` (the first is the default) and `ALLOWED_ORIGINS`, give the token access
and make the label there. `TURNSTILE_HOSTNAMES = "bvweerd.github.io"` accepts only tokens from that host; leave it out
when you use Turnstile's test keys.

## Synchronisation

One row per sync code and site in D1: a SHA-256 hash of the code (never the code itself), a revision number and the
progress, gzipped (`gz1:` + base64; older rows are JSON). Merging happens in the browser.

```
GET /sync/<code>?site=<STORAGE_PREFIX>[&since=<rev>]   → { ok, rev, data?, gzip: true }
PUT /sync/<code>?site=<STORAGE_PREFIX>   { rev, data }  → { ok, rev }, or 409 { rev, data } if rev is old
```

The app sends gzip (`Content-Type: application/gzip`) only after it has seen `gzip: true`; older apps that send JSON
keep working. The limit is 5 MB of unpacked JSON (everything finished is about 0.7 MB on A and 0.9 MB on B; gzipped
180–240 kB). `SYNC_SITES` lists the sites that may synchronise.

Free limits (November 2026): 100,000 requests and 100,000 written rows a day, 500 MB per database. One sync costs 1–2
requests and at most one row.

**Setting up (once):** `npx wrangler d1 create svensk-ovningar-sync`, put the `database_id` in `wrangler.toml`, then
`npx wrangler d1 migrations apply svensk-ovningar-sync --remote` and `npx wrangler deploy`. Set the repository variable
`SYNC_URL` (same address as `REPORT_URL`) in **both** repos and run the Pages workflow again. Without the block
`[[d1_databases]]`, `/sync/` answers 503 and reports still work.

## Testing locally

`npm test` in the root runs `worker/*.test.js`. With a real Worker, put this in `worker/.dev.vars` (ignored by git):

```
TURNSTILE_SECRET=1x0000000000000000000000000000000AA
GITHUB_TOKEN=<a token, for example for a test repo>
```

```bash
npx wrangler d1 migrations apply svensk-ovningar-sync --local   # in worker/
npx wrangler dev                                                # in worker/
VITE_REPORT_URL=http://localhost:8787/ VITE_SYNC_URL=http://localhost:8787/ VITE_TURNSTILE_SITEKEY=1x00000000000000000000AA npm run dev
```

The two `1x…AA` values are Turnstile's official test keys, which always pass.
