// Manifest and service worker that scripts/pwa.mjs makes during the build.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { manifest, serviceWorker, pwaPlugin } from '../scripts/pwa.mjs';
import { APP, STORAGE_PREFIX } from '../src/config.js';

const root = path.resolve(import.meta.dirname, '..');
const publicDir = path.join(root, 'public');

// Runs generateBundle of the plugin on a fake bundle and returns the emitted files.
function build(bundle) {
  const plugin = pwaPlugin();
  plugin.configResolved({ publicDir });
  const out = {};
  plugin.generateBundle.call({
    emitFile: (f) => { out[f.fileName] = f.source; },
    error: (msg) => { throw new Error(msg); },
  }, {}, bundle);
  const files = JSON.parse(out['sw.js'].match(/const FILES = (.*);/)[1]);
  const version = out['sw.js'].match(/const CACHE = PREFIX \+ "(.*)";/)[1];
  return { out, files, version };
}

const bundle = (js = 'console.log(1)') => ({
  'index.html': { type: 'asset', source: '<!doctype html>' },
  'assets/index-abc.js': { type: 'chunk', code: js },
  'assets/index-abc.js.map': { type: 'asset', source: '{}' },
  'assets/index-def.css': { type: 'asset', source: 'body{}' },
});

describe('manifest', () => {
  it('uses the name from config.js and existing icons', () => {
    const m = manifest();
    expect(m.name).toBe(APP.name);
    expect(m.short_name).toBe(APP.shortName);
    expect(m.short_name.length).toBeLessThanOrEqual(15);
    expect(m.start_url).toBe('./');
    expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const icon of m.icons) expect(fs.existsSync(path.join(publicDir, icon.src)), icon.src).toBe(true);
    expect(fs.existsSync(path.join(publicDir, 'icons/apple-touch-icon.png'))).toBe(true);
  });
});

describe('service worker', () => {
  it('is valid JavaScript', () => {
    expect(() => new Function(serviceWorker(['./', 'index.html'], 'v1'))).not.toThrow();
  });

  it('has a cache name per site that is not a prefix of the one of the other site', () => {
    // Both sites are on the same domain; each site only cleans up caches with its own prefix.
    expect(STORAGE_PREFIX).not.toContain(':');
    expect(serviceWorker([], 'v1')).toContain(`const PREFIX = "${STORAGE_PREFIX}:app:";`);
  });

  it('puts all built files and icons in the cache, without sourcemaps', () => {
    const { out, files } = build(bundle());
    expect(files).toEqual(expect.arrayContaining([
      './', 'index.html', 'assets/index-abc.js', 'assets/index-def.css', 'manifest.webmanifest',
      'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
    ]));
    expect(files).not.toContain('assets/index-abc.js.map');
    expect(files).not.toContain('sw.js');
    expect(JSON.parse(out['manifest.webmanifest']).name).toBe(APP.name);
  });

  it('gets a new version as soon as the content changes, and not otherwise', () => {
    expect(build(bundle()).version).toBe(build(bundle()).version);
    expect(build(bundle('console.log(2)')).version).not.toBe(build(bundle()).version);
  });

  it('refuses a build without index.html', () => {
    const b = bundle();
    delete b['index.html'];
    expect(() => build(b)).toThrow(/index.html/);
  });
});
