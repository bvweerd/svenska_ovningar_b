import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { defineConfig } from 'vite';
import * as yaml from 'js-yaml';
import { pwaPlugin } from './scripts/pwa.mjs';
import { methodPlugin } from './scripts/method.mjs';

// Loads .yaml files as JavaScript objects.
const yamlPlugin = {
  name: 'yaml',
  transform(code, id) {
    if (!id.endsWith('.yaml')) return null;
    return { code: `export default ${JSON.stringify(yaml.load(code))};`, map: null };
  },
};

// Version for the About page: major.minor from package.json, the last number is the number of
// commits (goes up with every change). In GitHub Actions this needs fetch-depth: 0.
function appVersion() {
  const [major, minor] = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version.split('.');
  let build = '0';
  try {
    build = execSync('git rev-list --count HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    // no git available
  }
  return `${major}.${minor}.${build}`;
}

export default defineConfig({
  define: { 'import.meta.env.APP_VERSION': JSON.stringify(appVersion()) },
  base: './',
  plugins: [yamlPlugin, pwaPlugin(), methodPlugin()],
  // A file of its own for each chapter: no bundle over 500 kB, and a new version of one chapter
  // leaves the rest of the browser cache and the service worker alone.
  build: {
    // The default target of Vite 6. Newer Vite versions drop phones and tablets from before 2023.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/content\/exams\/[^/]*\.yaml$/.test(id)) return 'exams';
          const m = id.match(/content\/chapters\/(\d+)-[^/]*\.yaml$/);
          return m ? `chapter-${m[1]}` : undefined;
        },
      },
    },
  },
  test: {
    // Node 25+ has its own (file based) localStorage, which hides the one of happy-dom.
    execArgv: ['--no-experimental-webstorage'],
    include: ['tests/**/*.test.js', 'worker/**/*.test.js'],
    // npm run coverage (also in CI): fails if the coverage of src/ drops below this limit. Raise the limit
    // when the coverage goes up; do not lower it to make a test pass.
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      reporter: ['text-summary'],
      thresholds: { lines: 83, statements: 80, functions: 80, branches: 67 },
    },
  },
});
