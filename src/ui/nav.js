// Back button in the installed app (Android): to the parent page, as in an app, not to the previous page as in a
// browser. In a normal browser tab nothing changes.
//
// The app keeps its own stack of pages (e.g. home → chapter → exercise). The browser history always has at most
// two entries: the home page and the current page. Back removes the top page from the stack and makes the page
// below it the current entry again; on the home page, back closes the app.
//
// - To a page that is already on the stack: back to that position (the rest is dropped).
// - Otherwise pages that do not belong above it are dropped, and missing parent pages are added: from one exercise
//   to the next exercise, back is therefore the chapter, not the previous exercise.
// - Explanation (grammar) is reference material: it goes on top of what was already there, so that back returns to
//   the exercise.

const pathOf = (href) => String(href ?? '').replace(/^#/, '').split('?')[0].replace(/\/+$/, '') || '/';

// Separate pages that belong to an overview page.
const PARENT = { statistieken: '/voortgang', prestaties: '/voortgang', luisteren: '/instellingen' };

/** Parent page of a path, or null for the home page. */
export function parentOf(href) {
  const p = pathOf(href).split('/').filter(Boolean);
  if (!p.length) return null;
  if (p[0] === 'k' && p.length > 2) return `/k/${p[1]}`;
  if (p[0] === 'oefenen' && p[1] === 'spel' && p[2]) return '/oefenen/spel';
  if (p[0] === 'oefenen' && p[1] === 'proefexamen' && p[2]) return p[3] ? `/oefenen/proefexamen/${p[2]}` : '/oefenen/proefexamen';
  if (p[0] === 'oefenen' && p[1]) return '/oefenen';
  if (PARENT[p[0]]) return PARENT[p[0]];
  return '/';
}

/** All parent pages, from the home page up to and including the direct parent. */
export function ancestors(href) {
  const out = [];
  for (let p = parentOf(href); p; p = parentOf(p)) out.unshift(p);
  return out;
}

/** Href without one-time commands (?opnieuw): coming back to an exercise does not restart it. */
function stored(href) {
  const [p, q] = String(href).split('?');
  if (!q) return p;
  const params = new URLSearchParams(q);
  params.delete('opnieuw');
  const rest = params.toString();
  return rest ? `${p}?${rest}` : p;
}

const isLookup = (href) => /^\/(k\/\d+\/g\/|grammatica$)/.test(pathOf(href));

/** New stack (list of hrefs, '#/' at the bottom) after opening href. */
export function nextStack(stack, href) {
  const path = pathOf(href);
  const item = stored(href);
  const at = stack.findIndex((h) => pathOf(h) === path);
  if (at >= 0) return [...stack.slice(0, at), item];
  if (isLookup(href) && stack.length > 1) return [...stack, item];
  const up = ancestors(href);
  const kept = [...stack];
  while (kept.length > 1 && !up.includes(pathOf(kept[kept.length - 1]))) kept.pop();
  const missing = up.slice(up.indexOf(pathOf(kept[kept.length - 1])) + 1).map((a) => `#${a}`);
  return [...kept, ...missing, item];
}

let navigateImpl = (href) => { location.hash = href; };

/** To a page within the site (use this instead of location.hash = …). */
export const navigate = (href) => navigateImpl(href);

/**
 * Turns on the app navigation (call only in the installed app).
 * Pages are drawn through the normal hashchange event.
 */
export function initAppNav() {
  const fire = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
  const home = '#/';
  const first = location.hash || home;
  let stack = nextStack([home], first);
  let onTop = false; // is there a page entry above the home entry in the browser history?
  let goingHome = false;

  const show = (href) => {
    const top = href ?? stack[stack.length - 1];
    if (stack.length === 1) {
      if (onTop) {
        goingHome = true;
        history.back(); // popstate → home; the app closes the next time you go back
      } else {
        history.replaceState(null, '', home);
        fire();
      }
      return;
    }
    if (onTop) history.replaceState(null, '', top);
    else history.pushState(null, '', top);
    onTop = true;
    fire();
  };

  history.replaceState(null, '', home);
  if (stack.length > 1) {
    history.pushState(null, '', first);
    onTop = true;
  }

  window.addEventListener('popstate', () => {
    onTop = false;
    if (goingHome) {
      goingHome = false;
      return; // hashchange draws the home page
    }
    stack = stack.slice(0, -1);
    if (stack.length > 1) {
      history.pushState(null, '', stack[stack.length - 1]);
      onTop = true;
    }
    // After this the browser itself sends a hashchange with the new page.
  });

  navigateImpl = (href) => {
    stack = nextStack(stack, href);
    show(stack.length > 1 ? href : undefined);
  };

  // Links within the site go through the stack, not through the browser history.
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href^="#/"]');
    if (!a || a.target) return;
    e.preventDefault();
    navigate(a.getAttribute('href'));
  });
}
