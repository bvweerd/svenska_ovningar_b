# Working agreements for agents

Practice site for Swedish, for speakers of Dutch, in two repos next to each other: `svenska_ovningar` (A1–A2,
chapters 0–12) and `svenska_ovningar_b` (B1–B2, 13–30). Static PWA: vanilla JS + Vite, content in YAML, progress in
localStorage. Commands and the two-repo workflow: `../svenska_ovningar/README.md`. The owner writes Dutch. Code, comments, documents and
commit messages are English; the interface, explanations and tips are Dutch.

Read before you start: `../svenska_ovningar/PLAN.md` for work on content (rules, didactic line; test every proposal against it and say
in the delivery how it fits), and `CONTENT.md` (writing exercises) and `ARCHITECTURE.md` (code) there. They exist only in
`svenska_ovningar` and hold for both sites.

## Rules (agreed with the owner)

- **No AI and no external services**; everything works offline. Exceptions: GoatCounter (anonymous), "Fout gezien?"
  and opt-in synchronisation through our own Cloudflare Worker (`worker/` in the B repo).
- **The app checks, not the learner**: no self-assessment. **No speaking or recording.**
- **Our own work**: copy or mine nothing from a course book, answer keys included.
- **Language review** of every new or changed Swedish sentence before publication, by a separate subagent that does
  not know the work (checklist in `../svenska_ovningar/CONTENT.md`). Process the findings and have the changes checked again.
- **In doubt → owner.** If the owner cannot judge it either, leave it out.

## Invariants

- **Progress hangs on ids**: never change a question id, exercise id, chapter number or badge id. Moving is fine.
  New questions without id → `npm run ids`.
- **Stored or linked Dutch words are data, do not translate them**: storage keys, `woord` in review keys, the topic
  `woordenschat`, exercise ids, routes (`#/oefenen`), analytics paths, `kind` values, the Worker's error codes.
- **Shared code is equal in both repos** (list and merge order in `../svenska_ovningar/README.md`). Change one, copy, `npm run check-sync`.
- Layers `core` < `platform` < `app` < `ui` < `main.js`, at most 400 lines per file: `tests/architecture.test.js`.
- Do not lower the coverage thresholds to make a test pass.

## Checking and delivering

1. In **both** repos: `npm test`, `npm run build`, `npm run check-sync`.
2. Interface changed: also `npm run smoke` and `npm run test:ui`, and look at it at phone size, light and dark.
3. Content changed: `npm run difficulty-report` and `npm run content-report` (goal: 0 points of attention).
4. Work on your own branch, with the same name and commit message in both repos. **Check with
   `git branch --show-current` before every commit.**
5. `main` publishes to GitHub Pages: only push or merge when the owner asks (`dev` on request). Standing permission: a
   small correction for a report ("Fout gezien?", label `melding`) goes to `main` once all checks pass. In doubt, or
   when it is more than a small correction: ask first.
