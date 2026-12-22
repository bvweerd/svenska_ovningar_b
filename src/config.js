// Settings of the site.
//
// The code in src/ and tests/ is the same in svenska_ovningar (A1–A2) and svenska_ovningar_b (B1–B2).
// Only this file differs per site. Check with: npm run check-sync

// ---------- Per site ----------
/** Prefix for the storage in the browser; both sites are on the same domain. */
export const STORAGE_PREFIX = 'svensk-ovningar-b';

/** Paths in GoatCounter get this prefix, so that they are separate from the other site. */
export const PATH_PREFIX = '/b';

/** The issues from "Fout gezien?" go to this repo. The Worker only accepts repos from its own list. */
export const REPORT_REPO = 'bvweerd/svenska_ovningar_b';

/** Texts on the start and about page. */
export const SITE_TEXT = {
  lead: 'Zweeds op B1- en B2-niveau: lezen, luisteren, grammatica, woordenschat en schrijven, hoofdstuk voor hoofdstuk. Elke oefening wordt meteen nagekeken, en bij een fout krijg je een tip.',
  about: 'Svenska övningar B1–B2 is een gratis oefensite voor Nederlandstaligen die Zweeds leren op gevorderd niveau. Het vervolgt de beginnerssite (hoofdstuk 0–12) met twaalf hoofdstukken op B1 (13–24) en zes op B2 (25–30). Elk hoofdstuk heeft een thema, een praktisch doel en een schrijfdoel, met lezen, luisteren, grammatica, woordenschat en schrijven.',
};

/** Name and description as an app (manifest, home screen). */
export const APP = {
  name: 'Svenska övningar B1–B2',
  shortName: 'Svenska B1–B2',
  description: 'Zweeds oefenen op B1- en B2-niveau, automatisch nagekeken met tips.',
};

/** The other site: [text before the link, link text, text after the link]. */
export const SIBLING = {
  href: 'https://bvweerd.github.io/svenska_ovningar/',
  home: ['Nog niet zo ver? Hoofdstuk 0–12 (A1–A2) staan op ', 'de beginnerssite', '.'],
  about: ['De beginnersstof vind je op ', 'de A1–A2-site', '. Je voortgang wordt per site apart bewaard.'],
};

// ---------- The same for both sites ----------
// GoatCounter code for anonymous visitor and item statistics (https://www.goatcounter.com).
// Leave empty to measure nothing. The data goes to https://<code>.goatcounter.com.
export const GOATCOUNTER_CODE = import.meta.env?.VITE_GOATCOUNTER || 'bvweerd';

// Error reports: address of the Cloudflare Worker (in the B1–B2 repo, folder worker/) and the
// public sitekey of Turnstile. Leave either one empty to hide the "Fout gezien?" button.
export const REPORT_URL = import.meta.env?.VITE_REPORT_URL || '';
export const TURNSTILE_SITEKEY = import.meta.env?.VITE_TURNSTILE_SITEKEY || '';

// Synchronization of progress between devices: address of the same Worker (folder worker/ in the B1–B2 repo,
// with a D1 database). Leave empty to hide synchronization.
export const SYNC_URL = import.meta.env?.VITE_SYNC_URL || '';
