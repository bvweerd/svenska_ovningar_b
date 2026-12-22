// Awarding badges: after every change of the progress, check whether a badge was added.
import { course } from './content.js';
import { progressStore } from './progress.js';
import { awardBadges, badgeOverview } from '../core/rewards/badges.js';
import { trackEvent } from '../platform/analytics.js';

/** All badges with their state (for the badges page). */
export const badges = () => badgeOverview(progressStore.get(), course);

/**
 * @param onAward(fresh)  new badges after something the learner did here (show a message).
 * Badges that turn out to be earned already at the start (old progress) or that come in through
 * synchronization or import are added silently.
 */
export function initBadges({ onAward = () => {} } = {}) {
  // Only these parts of the progress count for a badge. The pure functions keep unchanged parts as the
  // same object, so "nothing changed" is a comparison of references (no need to go through all chapters
  // at every setting or "continue where you were").
  const SLICES = ['items', 'srs', 'ex', 'tests', 'games', 'days', 'goalDays', 'dictee', 'badges'];
  let seen = null;
  const award = (state, announce) => {
    if (seen && SLICES.every((k) => state[k] === seen[k])) return;
    seen = state;
    const out = awardBadges(state, course);
    if (!out.fresh.length) return;
    progressStore.set(out.state, 'badge');
    if (!announce) return;
    for (const b of out.fresh) trackEvent(`badge/${b.id}`, `Badge: ${b.title}`);
    onAward(out.fresh);
  };
  award(progressStore.get(), false);
  progressStore.subscribe((state, { reason }) => {
    if (reason !== 'badge') award(state, reason === 'local');
  });
}
