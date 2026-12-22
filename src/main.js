// Composition: create everything and tie it together. There is no page and no logic here.
import './styles.css';
import { course } from './app/content.js';
import {
  getPref, setPref, migrateToIds, migrateSrs, progressSnapshot, mergeProgress, progressStore,
} from './app/progress.js';
import { bindProgress, initSync } from './platform/sync.js';
import { usePrefs } from './platform/speech.js';
import { initPwa, isStandalone } from './platform/pwa.js';
import { writeFailed } from './platform/storage.js';
import { toast } from './ui/components/toast.js';
import { initAnalytics, trackPage, trackFirstVisit } from './platform/analytics.js';
import { knownWords } from './core/content/known-words.js';
import { setKnownWords } from './ui/items/tiles.js';
import { reportSpeechStatus } from './ui/views/listen.js';
import { createMenu } from './ui/menu.js';
import { initAppNav } from './ui/nav.js';
import { showUpdate } from './ui/components/pwa.js';
import { countVisit } from './ui/onboarding.js';
import { charBar } from './ui/components/charbar.js';
import { themeToggle } from './ui/components/theme.js';
import { createRouter } from './ui/router.js';
import { routes } from './ui/routes.js';
import { initBadges } from './app/rewards.js';
import { announceBadges } from './ui/views/badges.js';

const app = document.getElementById('app');

usePrefs(getPref, setPref);
bindProgress(progressSnapshot, mergeProgress);
setKnownWords(...knownWords(course));
// Convert old progress (stored by the position of an item) to item ids, once.
migrateToIds(course);
migrateSrs(course);
const updateMenu = createMenu(course);
initAnalytics();
initPwa({ onUpdate: showUpdate });
// Before countVisit: whoever came before counts as an existing browser.
trackFirstVisit((getPref('visits', 0) ?? 0) > 0);
countVisit();
reportSpeechStatus();
// Installed app: the back button goes to the parent page (see nav.js).
if (isStandalone()) initAppNav();

const router = createRouter({
  root: app,
  routes,
  after(path) {
    updateMenu(path);
    trackPage(path, document.title);
    window.scrollTo(0, 0);
    app.focus({ preventScroll: true });
  },
});
charBar();
themeToggle();
router.start();
// Progress from outside (other device, import, reset): redraw pages without input.
progressStore.subscribe((_state, { reason }) => {
  if (reason === 'sync' || reason === 'import' || reason === 'reset') router.refresh();
});
initBadges({ onAward: announceBadges });
// If saving fails, say so once: otherwise the app seems to forget progress.
let warned = false;
progressStore.subscribe(() => {
  if (warned || !writeFailed()) return;
  warned = true;
  toast('Je voortgang kan op dit apparaat niet worden opgeslagen (opslag vol, of een privévenster). Exporteer je voortgang op de pagina Voortgang, of zet synchroniseren aan.', { ms: 15000 });
});
initSync();
