// Router: a table of routes (ui/routes.js) instead of a chain of ifs.
//
// A route: { path: '/k/:ch/o/:ex', view, refresh? }
//   view({ params, query, signal }) → element or null (= page not found). The page sets document.title itself.
//   signal: AbortSignal that aborts as soon as you leave the page. Pass it to
//           addEventListener(…, { signal }) and clear timers with signal.addEventListener('abort', …).
//   refresh: true → the page is drawn again when progress comes in from outside
//           (sync, import). Only for pages without input that you could lose.
import { h } from './dom.js';

const notFound = () =>
  h('div', { class: 'prose' }, h('h1', {}, 'Pagina niet gevonden'), h('p', {}, h('a', { href: '#/' }, 'Terug naar de start')));

/** '/k/:ch' → RegExp with named groups. */
export function compile(path) {
  const pattern = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, '(?<$1>[^/]+)');
  return new RegExp(`^${pattern}/?$`);
}

/** Finds the route for a path; returns { route, params } or null. */
export function matchRoute(compiled, path) {
  for (const route of compiled) {
    const m = route.re.exec(path);
    if (m) return { route, params: { ...m.groups } };
  }
  return null;
}

/** '#/k/13/o/lasa?opnieuw' → { path: '/k/13/o/lasa', query } */
export function parseHash(hash) {
  const [rawPath, rawQuery = ''] = String(hash ?? '').replace(/^#/, '').split('?');
  return { path: rawPath || '/', query: new URLSearchParams(rawQuery) };
}

/**
 * @param root    element that holds the page
 * @param routes  see above
 * @param after(path)  after drawing (update menu, counter, scrolling)
 */
export function createRouter({ root, routes, after = () => {} }) {
  const compiled = routes.map((r) => ({ ...r, re: compile(r.path) }));
  let controller = null;
  let current = null;

  function render() {
    const { path, query } = parseHash(location.hash);
    controller?.abort();
    controller = new AbortController();
    const found = matchRoute(compiled, path);
    const out = found ? found.route.view({ params: found.params, query, signal: controller.signal }) : null;
    const el = out ?? notFound();
    current = found?.route ?? null;
    // Reading exercises show text and questions side by side on wide screens.
    root.classList.toggle('wide', !!el.querySelector?.('.reading-layout'));
    root.replaceChildren(el);
    after(path);
  }

  return {
    render,
    /** Draw again if the current page wants that (see refresh). */
    refresh() {
      if (current?.refresh) render();
    },
    start() {
      window.addEventListener('hashchange', render);
      render();
    },
  };
}
