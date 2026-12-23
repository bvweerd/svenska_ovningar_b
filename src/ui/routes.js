// All pages of the site. See ui/router.js for what a route is.
import { chapterByNo } from './shared.js';
import { viewHome } from './views/home.js';
import { viewChapter } from './views/chapter.js';
import { viewExercise } from './views/exercise.js';
import { viewMix, viewWeak, viewWeakAll } from './views/review.js';
import { viewGrammarIndex, viewGrammar } from './views/grammar.js';
import { viewAbout } from './views/about.js';
import { viewMethod } from './views/method.js';
import { viewProgress } from './views/progress.js';
import { viewSettings } from './views/settings.js';
import { viewLink } from './views/sync.js';
import { viewBadges } from './views/badges.js';
import { viewStats } from './views/stats.js';
import { viewPrintCard, viewPrintChapter, viewPrintAll } from './views/print.js';
import { viewListenSettings, viewDictation } from './views/listen.js';
import { viewPracticeHub } from './views/practice/hub.js';
import { viewDaily } from './views/practice/daily.js';
import { viewVerbTrainer } from './views/practice/verbs.js';
import { viewFlashcards } from './views/practice/flashcards.js';
import { viewTest } from './views/practice/test.js';
import { viewPlacement } from './views/practice/placement.js';
import { viewExamHub, viewExam } from './views/exam/hub.js';
import { viewExamPart } from './views/exam/part.js';
import { examById, partById } from '../app/exam.js';
import { viewLevelTest } from './views/practice/level-test.js';
import { viewGames, viewGame, GAMES } from './views/practice/games.js';

/** Route within a chapter: only if the chapter exists and is open. */
const inChapter = (view) => ({ params, ...rest }) => {
  const ch = chapterByNo(params.ch);
  return ch?.available ? view(ch, { params, ...rest }) : null;
};

export const routes = [
  { path: '/', view: () => viewHome(), refresh: true },
  { path: '/over', view: () => viewAbout() },
  { path: '/verantwoording', view: ({ signal }) => viewMethod({ signal }) },
  { path: '/voortgang', view: () => viewProgress(), refresh: true },
  { path: '/instellingen', view: () => viewSettings() },
  { path: '/koppel', view: () => viewLink() },
  { path: '/koppel/:code', view: ({ params }) => viewLink(params.code) },
  { path: '/luisteren', view: () => viewListenSettings() },
  { path: '/grammatica', view: () => viewGrammarIndex() },
  { path: '/grammatica/print', view: ({ signal }) => viewPrintAll({ signal }) },
  { path: '/herhalen', view: () => viewWeakAll() },
  { path: '/prestaties', view: () => viewBadges(), refresh: true },
  { path: '/statistieken', view: () => viewStats(), refresh: true },
  { path: '/niveautoets', view: ({ signal }) => viewLevelTest({ signal }) },
  { path: '/oefenen', view: () => viewPracticeHub(), refresh: true },
  { path: '/oefenen/herhaling', view: ({ query }) => viewDaily({ query }) },
  { path: '/oefenen/werkwoorden', view: () => viewVerbTrainer() },
  { path: '/oefenen/luisteren', view: ({ query }) => viewDictation(query) },
  { path: '/oefenen/spel', view: () => viewGames() },
  { path: '/oefenen/spel/:id', view: ({ params, signal }) => (GAMES[params.id] ? viewGame(params.id, { signal }) : null) },
  { path: '/oefenen/proefexamen', view: () => viewExamHub(), refresh: true },
  { path: '/oefenen/proefexamen/:exam', view: ({ params }) => {
    const exam = examById(params.exam);
    return exam ? viewExam(exam) : null;
  }, refresh: true },
  { path: '/oefenen/proefexamen/:exam/:part', view: ({ params, signal }) => {
    const exam = examById(params.exam);
    const part = exam && partById(exam, params.part);
    return part ? viewExamPart(exam, part, { signal }) : null;
  } },
  { path: '/k/:ch', view: inChapter((ch) => viewChapter(ch)), refresh: true },
  { path: '/k/:ch/o/:ex', view: inChapter((ch, { params, query }) => {
    const ex = ch.exercises.find((e) => e.id === params.ex);
    return ex ? viewExercise(ch, ex, query) : null;
  }) },
  { path: '/k/:ch/g/:id', view: inChapter((ch, { params }) => {
    const card = ch.grammar.find((g) => g.id === params.id);
    return card ? viewGrammar(ch, card) : null;
  }) },
  { path: '/k/:ch/g/:id/print', view: inChapter((ch, { params, signal }) => {
    const card = ch.grammar.find((g) => g.id === params.id);
    return card ? viewPrintCard(ch, card, { signal }) : null;
  }) },
  { path: '/k/:ch/print', view: inChapter((ch, { signal }) => (ch.grammar.length ? viewPrintChapter(ch, { signal }) : null)) },
  { path: '/k/:ch/mix', view: inChapter((ch) => viewMix(ch)) },
  { path: '/k/:ch/fouten', view: inChapter((ch) => viewWeak(ch)) },
  { path: '/k/:ch/toets', view: inChapter((ch) => viewTest(ch)) },
  { path: '/k/:ch/instap', view: inChapter((ch) => viewPlacement(ch)) },
  { path: '/k/:ch/kaarten', view: inChapter((ch, { signal }) => viewFlashcards(ch, { signal })) },
];
