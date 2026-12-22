// The <body> of index.html for UI tests, without <script> elements (the tests load main.js themselves).
// Through the DOM parser of happy-dom, not with a regular expression: that misses variants such as
// `</script >` (CodeQL: incomplete sanitization).
import fs from 'node:fs';
import path from 'node:path';

export function pageBody() {
  const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script')) s.remove();
  return doc.body.innerHTML;
}
