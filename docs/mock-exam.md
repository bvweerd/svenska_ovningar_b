# Mock exams and official practice exams

Page `#/oefenen/proefexamen`, reached from Oefenen, from chapters 24 and 30, and from both final tests
(`eindtoets-b1`, `eindtoets-b2`). Content: [`content/exams/`](../content/exams/): `format.yaml` (links, parts, times,
tips for rereading your own text) and one file per version (`a.yaml`, `b.yaml`). Everything in it is our own; nothing is taken from
an official exam.

## Official exams

Opened and checked on **23 December 2026**, on the publisher's own site. The app shows this date (`checked`).

| Exam | Publisher, page | What the page offers |
|---|---|---|
| Swedex B2C1 and A2B1 | Folkuniversitetet, [mock exams](https://www.folkuniversitetet.se/in-english/swedex-swedish-examinations/mock-exams/) | complete sample tests with sound and key |
| Tisus | Stockholm University, [reading](https://www.su.se/enheter/tisus---test-i-svenska-for-universitets--och-hogskolestudier/om-tisus/lasforstaelse), [writing](https://www.su.se/enheter/tisus---test-i-svenska-for-universitets--och-hogskolestudier/om-tisus/skriftlig-fardighet), [speaking](https://www.su.se/enheter/tisus---test-i-svenska-for-universitets--och-hogskolestudier/om-tisus/muntlig-fardighet-sverige) | sample test per part |
| National tests, svenska som andraspråk | Uppsala University, [level 1](https://www.uu.se/nationella-prov/svenska-och-svenska-som-andrasprak/gymnasiet/gy1/exempel-pa-provmaterial-i-niva-1), [course 3](https://www.uu.se/nationella-prov/svenska-och-svenska-som-andrasprak/gymnasiet/gy3/exempel-pa-provmaterial-i-kurs-3) | sample tasks, no complete tests |
| National test, sfi course D | Stockholm University, [about the tests](https://www.su.se/enheter/nationella-prov-i-sfi/om-sfi-proven) | explanation only; the tests are secret |

**Swedex stops:** it cannot be taken after 31 December 2026 and no successor is announced
([notice](https://www.folkuniversitetet.se/in-english/swedex-swedish-examinations/important-information/)). The app says so.
Check early in 2027 whether the sample tests are still online, and whether another exam fits better.

## Why the format of Swedex B2C1

It is the only general exam at the end level of this site (B2) with a public description and sample test for all four
skills. Tisus has no listening part and is harder; the national tests belong to a school course and are not public.

Sources: the [test format](https://www.folkuniversitetet.se/globalassets/dokumentbanken/lokala-dokument/dokument_region_vast/goteborg/swedex/modelltest-b2c1/b2c1-testformat.pdf)
and sample test, and the [FAQ](https://www.folkuniversitetet.se/in-english/swedex-swedish-examinations/faq/).

| Part | Swedex B2C1 | Ours |
|---|---|---|
| Reading, 60 min, 35 points | 16 true/false on letters to the editor; 6 multiple choice on a long text; 7 on words in that text; 6 short answers on an informative text | the same |
| Listening, about 30 min, 35 points | 7 dialogues; 4 radio items with 6 headings; 6 short answers on a meeting; 12 gaps in a talk, heard twice; 6 questions on a second talk | the same, read by the browser's voice |
| Writing, 90 min | one text of about 350–400 words on a theme, with support words | the same, without a score: the learner sees an example text and what to look for |
| Speaking, about 25 min | in pairs: a prepared talk with discussion, then statements to discuss | not in the app: see below |
| Pass rule | B2 from 20 and C1 from 25 of 35 for reading and listening; each part judged separately, the lowest part counts | shown as a comparison only |

Where we deviate:

- **Språk** (20 questions, 20 minutes) is ours: Swedex does not test grammar separately. It has its own score.
- Each part is taken and handed in separately, and the clock only runs while the page is open.
- The learner starts each sound. With time it plays as often as in the exam, without time as often as you like. Without
  a Swedish voice the text can be read instead, and the result says so.
- Multiple choice for the radio headings instead of matching on paper.
- Short answers: one wrong letter in a word of five letters or more is accepted (never in a number). A right answer in
  other words than the listed ones is counted wrong. The 12 gaps and Språk must be spelled right.
- The questions are not calibrated, so the app never turns a score into a level.
- **No speaking and no self-assessment**, as agreed with the owner (`CLAUDE.md`). For speaking the page points to the
  official examples.

The tips for rereading follow what Swedex says it assesses and the B2 column of the official European
[grid](https://europass.europa.eu/system/files/2020-05/CEFR%20self-assessment%20grid%20SV.pdf) (opened 23 December 2026).

## Editing

- `src/core/exam/validate.js` describes and checks the content: 35 points for reading and listening, unique ids, an
  explanation with every question, right answers spread over the positions, existing chapters and topics.
  `tests/exam-content.test.js` runs it, and also checks that the right option is not usually the longest.
- `chapters` (texts) and `topic` (Språk) drive the advice after a part.
- In `answers`, `[x]` is optional and `{a|b}` a choice; a choice that is optional is `[{a|b}]`. The first variant is shown.
- Never change a question id: results keep the ids of the wrong answers.
- A third version is one more file; a site without `content/exams/` shows nothing.

## Where things are stored

Results: `exams` in the progress, so also in export, import and synchronisation. The part in progress
(`…:exam:v1`, `src/app/exam-runs.js`) and the written text (`…:texts:v1`) stay on the device. Erasing the progress erases
all three.
