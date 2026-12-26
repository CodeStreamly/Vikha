// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Which of these is you?»: SignIn's step right after entering, and GanttApp's `match`, whose menu of the person opens
 * TrackerMatch in a window to change or undo it.
 *
 * @remarks
 * It draws nothing of its own: both are the design system's, and the page only passes the offer and its callbacks.
 */
import type { GanttAppProps, PressHow, SignInProps } from '../../../design-system/index.d.ts';
import type { MatchOffer } from '../application/match.ts';
import type { Host } from './host.ts';

/** What the step does: keep a match (null: nobody), resolving once kept; skip it. */
interface MatchDeps {
  readonly onMatch: (person: string | null, how?: PressHow) => Promise<unknown>;
  readonly onSkip: () => void;
}

/** The offer as the design system takes it, with the match's keeping. */
function matchOf(offer: MatchOffer, onMatch: MatchDeps['onMatch']): NonNullable<GanttAppProps['match']> {
  return { tracker: offer.tracker, people: [...offer.people], current: offer.current, onMatch };
}

/** GanttApp's `match`: the offer with its keeping; nothing when there is no offer. */
export function matchProps(offer: MatchOffer | null, onMatch: MatchDeps['onMatch']): Pick<GanttAppProps, 'match'> {
  return offer === null ? {} : { match: matchOf(offer, onMatch) };
}

/** SignIn's props for the step right after entering. */
function matchStep(offer: MatchOffer, deps: MatchDeps): SignInProps {
  return { match: { ...matchOf(offer, deps.onMatch), onSkip: deps.onSkip } };
}

/** Mount the step into `#root`. */
export function mountMatch(window: Host, offer: MatchOffer, deps: MatchDeps): void {
  const host = window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  window.ReactDOM.createRoot(host).render(window.React.createElement(window.Vikha.SignIn, matchStep(offer, deps)));
}
