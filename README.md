# Svenska övningar B1–B2

Practice site for Swedish at level B1 and B2, for speakers of Dutch: chapters 13–24 (B1) and 25–30 (B2), each with a
theme, a practical goal and a writing goal. The app checks every answer and gives a specific tip after a mistake;
Swedish is read aloud by the browser's voice. The site itself is in Dutch and Swedish. All material is our own; the
site is not connected to a publisher or course book.

**Site:** <https://bvweerd.github.io/svenska_ovningar_b/> · **Beginners (A1–A2):**
[svenska_ovningar](https://github.com/bvweerd/svenska_ovningar) · **Nederlands:** [README.nl.md](README.nl.md)

This repo shares its code with svenska_ovningar. The documents for both sites are there:

- [README](https://github.com/bvweerd/svenska_ovningar/blob/main/README.md): commands, publishing, and
  **the order for a change that lands in both repos**
- [CONTENT](https://github.com/bvweerd/svenska_ovningar/blob/main/CONTENT.md): writing exercises
- [ARCHITECTURE](https://github.com/bvweerd/svenska_ovningar/blob/main/ARCHITECTURE.md): code, progress, statistics
- [PLAN](https://github.com/bvweerd/svenska_ovningar/blob/main/PLAN.md): rules, didactic line, open points

Only here: [worker/](worker/README.md), the Cloudflare Worker for error reports and synchronisation of both sites, and
[docs/mock-exam.md](docs/mock-exam.md), the mock exams (`content/exams/`) and the links to official practice exams.

```bash
npm ci
npm run dev          # development server
npm test             # checking logic, content, interface and Worker
npm run build        # static site in dist/
npm run test:ui      # core tasks in a browser (once: npx playwright install chromium)
npm run check-sync   # shared code equal to ../svenska_ovningar
```

Every push to `main` is tested, built and put on GitHub Pages (`.github/workflows/pages.yml`).

## Licence

- **Code:** all rights reserved ([LICENSE](LICENSE)): reading is allowed; using, copying, changing or distributing
  only with written permission (ask in an issue). Versions published earlier under MIT stay MIT for those copies.
- **Lesson content** (`content/`): [CC BY-NC-SA 4.0](content/LICENSE.md).
