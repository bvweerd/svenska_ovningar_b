// The other course repo (svenska_ovningar ⇄ svenska_ovningar_b) is next to this repo,
// or at the place in SIBLING_DIR (used that way in GitHub Actions).
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const name = path.basename(root);
export const siblingName = name.endsWith('_b') ? name.slice(0, -2) : `${name}_b`;
export const sibling = process.env.SIBLING_DIR ? path.resolve(process.env.SIBLING_DIR) : path.resolve(root, '..', siblingName);
