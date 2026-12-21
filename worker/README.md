# Foutmeldingen via een Cloudflare Worker

Bij elke vraag op beide oefensites staat een knop **Fout gezien?**. Een gebruiker schrijft kort wat er niet klopt, en deze Worker maakt er een issue van: meldingen van de B1–B2-site in `bvweerd/svenska_ovningar_b`, van de A1–A2-site in `bvweerd/svenska_ovningar`. Elke site stuurt zijn repo mee (`REPORT_REPO` in `src/config.js`); de Worker accepteert alleen repo's uit `GITHUB_REPO`. Gebruikers hebben geen GitHub-account nodig.

```
site (GitHub Pages) ──POST──▶ Worker ──▶ Turnstile: is dit een mens?
                                     └─▶ GitHub API: issue aanmaken
```

- De vraag (als JSON), het antwoord van de gebruiker, het hoofdstuk en de oefening worden automatisch meegestuurd.
- Het GitHub-token staat alleen in de Worker, als secret. Het kan alleen issues aanmaken in de repo's die het token toestaat.
- Turnstile (gratis, van Cloudflare) houdt bots tegen. De Worker accepteert alleen verzoeken van de origins in `ALLOWED_ORIGINS`.
- `@naam` in een melding wordt onschadelijk gemaakt, zodat niemand ongewild gepingd wordt.

Zolang `REPORT_URL` en `TURNSTILE_SITEKEY` niet zijn ingesteld, blijft de knop verborgen. Er gebeurt dan niets.

## Eenmalig instellen

### 1. Label in GitHub
Maak in beide repo's een label `melding` aan (Issues → Labels → New label). Het token mag zelf geen labels aanmaken.

### 2. GitHub-token
GitHub → Settings → Developer settings → Fine-grained personal access tokens → *Generate new token*:
- **Repository access:** *Only select repositories* → `svenska_ovningar_b` en `svenska_ovningar`
- **Permissions:** *Issues: Read and write* (de rest blijft *No access*)
- Kies een vervaldatum en zet een herinnering om hem te vernieuwen.

### 3. Turnstile-widget
Cloudflare-dashboard → Turnstile → *Add widget*:
- **Hostnames:** `bvweerd.github.io` en `localhost`
- **Widget mode:** *Managed*

Je krijgt een **sitekey** (openbaar) en een **secret key** (geheim).

### 4. Worker deployen
```bash
cd worker
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put TURNSTILE_SECRET
npx wrangler deploy
```
Wrangler vraagt bij `secret put` om de waarde. Na `deploy` toont het het adres, bijvoorbeeld `https://svensk-ovningar-b.<account>.workers.dev`. `wrangler deploy` zet ook de variabelen uit `wrangler.toml` (de secrets blijven staan).

### 5. Site koppelen
In **beide** repo's: GitHub → repo → Settings → Secrets and variables → Actions → tabblad **Variables** → *New repository variable*:
- `REPORT_URL` = het Worker-adres uit stap 4
- `TURNSTILE_SITEKEY` = de sitekey uit stap 3

Start daarna de workflow *Deploy naar GitHub Pages* opnieuw, of push iets. De knop verschijnt dan op de site.

## Lokaal testen
```bash
set VITE_REPORT_URL=http://localhost:8787/&& set VITE_TURNSTILE_SITEKEY=1x00000000000000000000AA&& npx vite
```
`1x00000000000000000000AA` is de officiële testsleutel van Turnstile: die slaagt altijd. Draai de Worker lokaal met `npx wrangler dev` (in `worker/`), met in `worker/.dev.vars`:
```
TURNSTILE_SECRET=1x0000000000000000000000000000000AA
GITHUB_TOKEN=<token, of een token voor een testrepo>
```

## Aanpassen
- Alleen tokens van je eigen site: zet `TURNSTILE_HOSTNAMES = "bvweerd.github.io"` bij `[vars]`. Laat het leeg als je lokaal met de testsleutels van Turnstile werkt (die geven een andere hostnaam).
- Extra site of repo: voeg de repo toe aan `GITHUB_REPO` (komma-gescheiden; de eerste is de standaard) en zo nodig de origin aan `ALLOWED_ORIGINS`. Geef het token toegang tot die repo en maak daar het label `melding` aan. Zet in de site `REPORT_REPO` op die repo.
- De opbouw van het issue staat in `buildIssue()` in `src/index.js`. De tests staan in `tests/report.test.js` in de hoofdmap.

## Synchronisatie van voortgang

Dezelfde Worker bewaart voortgang voor het synchroniseren tussen apparaten (`src/sync.js`), in een
Cloudflare **D1**-database. Per synccode en site staat er één rij: een SHA-256-hash van de code (niet de
code zelf), een volgnummer en de voortgang, gezipt (`gz1:` + base64, ±5× kleiner; oudere rijen als JSON). Samenvoegen gebeurt in de browser; bij een verouderd
volgnummer geeft de Worker een 409 met de huidige stand, en de site voegt samen en probeert opnieuw.

```
GET /sync/<code>?site=<STORAGE_PREFIX>[&since=<rev>]   → { ok, rev, data? }
PUT /sync/<code>?site=<STORAGE_PREFIX>   { rev, data }  → { ok, rev } of 409 { rev, data }
```
Elk antwoord bevat `gzip: true`. Pas dan stuurt de app de body gezipt (`Content-Type: application/gzip`); een
oudere app die gewone JSON stuurt, blijft werken. Na een wijziging in `src/sync.js`: `npx wrangler deploy`.

Gratis limieten (november 2026): 100.000 Worker-verzoeken en 100.000 geschreven rijen per dag, 500 MB per
database. Een sync kost 1–2 verzoeken en hooguit 1 geschreven rij: ruim voor duizenden gebruikers per dag.
Een voortgang mag uitgepakt hooguit 5 MB JSON zijn (alles af is ±0,7 MB op A en ±0,9 MB op B; gezipt ±180–240 kB).

### Eenmalig instellen
```bash
cd worker
npx wrangler d1 create svensk-ovningar-sync
```
Zet het `database_id` uit de uitvoer in `wrangler.toml` (bij `[[d1_databases]]`). Daarna:
```bash
npx wrangler d1 migrations apply svensk-ovningar-sync --remote
npx wrangler deploy
```
Zet in **beide** repo's de repository-variabele `SYNC_URL` op het Worker-adres (hetzelfde als `REPORT_URL`)
en start de Pages-workflow opnieuw. Pas daarna verschijnt „Synchroniseren tussen apparaten” op de pagina Over.

Let op: met de plaatshouder `VUL-IN-NA-wrangler-d1-create` in `wrangler.toml` lukt `wrangler deploy` niet.
Wil je de Worker opnieuw deployen zonder synchronisatie, haal dan het blok `[[d1_databases]]` weg; `/sync/`
geeft dan een 503 en meldingen werken gewoon.

`SYNC_SITES` in `wrangler.toml` bepaalt welke sites mogen synchroniseren (hun `STORAGE_PREFIX`).

### Lokaal testen
```bash
npx wrangler d1 migrations apply svensk-ovningar-sync --local
npx wrangler dev
```
En de site met `VITE_SYNC_URL=http://localhost:8787/`.
