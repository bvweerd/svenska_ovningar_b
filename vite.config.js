import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { defineConfig } from 'vite';
import * as yaml from 'js-yaml';
import { pwaPlugin } from './scripts/pwa.mjs';
import { verantwoordingPlugin } from './scripts/verantwoording.mjs';

// Laadt .yaml-bestanden als JavaScript-objecten.
const yamlPlugin = {
  name: 'yaml',
  transform(code, id) {
    if (!id.endsWith('.yaml')) return null;
    return { code: `export default ${JSON.stringify(yaml.load(code))};`, map: null };
  },
};

// Versie voor de pagina Over: major.minor uit package.json, het laatste getal is het aantal
// commits (loopt bij elke wijziging op). In GitHub Actions is daarvoor fetch-depth: 0 nodig.
function appVersion() {
  const [major, minor] = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version.split('.');
  let build = '0';
  try {
    build = execSync('git rev-list --count HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    // geen git beschikbaar
  }
  return `${major}.${minor}.${build}`;
}

export default defineConfig({
  define: { 'import.meta.env.APP_VERSION': JSON.stringify(appVersion()) },
  base: './',
  plugins: [yamlPlugin, pwaPlugin(), verantwoordingPlugin()],
  // Elk hoofdstuk een eigen bestand: geen bundel boven de 500 kB, en een nieuwe versie van één hoofdstuk
  // laat de rest van de cache van de browser en de service worker ongemoeid.
  build: {
    // The default target of Vite 6. Newer Vite versions drop phones and tablets from before 2023.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    rollupOptions: {
      output: {
        manualChunks(id) {
          const m = id.match(/content\/chapters\/(\d+)-[^/]*\.yaml$/);
          return m ? `hoofdstuk-${m[1]}` : undefined;
        },
      },
    },
  },
  test: {
    // Node 25+ has its own (file based) localStorage, which hides the one of happy-dom.
    execArgv: ['--no-experimental-webstorage'],
    include: ['tests/**/*.test.js', 'worker/**/*.test.js'],
    // npm run coverage (ook in CI): faalt als de dekking van src/ onder deze grens zakt. Verhoog de grens
    // als de dekking stijgt; verlaag hem niet om een test te laten slagen.
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      reporter: ['text-summary'],
      thresholds: { lines: 83, statements: 80, functions: 80, branches: 67 },
    },
  },
});
