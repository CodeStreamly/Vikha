// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a person is among the people a connected tracker brings in: a match they say themselves, not a sign-in (#274).
 *
 * @remarks
 * Nobody is added to a local copy, so the team may name nobody by the email its one person enters with; that person
 * says which of the tracker's people they are, and the chart shows that person's tasks and load as theirs. The match
 * proves nothing and grants nothing: access stays with the email. It is kept in the workspace's settings under the
 * person's email in lower case; saying nobody (skipping, or undoing it) falls back to the team's record of the email.
 */
import { memberByEmail, type Team } from './team.ts';
import type { TrackerMatches, Workspace } from './workspace.ts';

/** One of the people a connected tracker brings in: their id there and the name shown. */
export interface TrackerPerson {
  readonly id: string;
  readonly name: string;
}

/** What the person said: a tracker person's id, null for nobody, undefined when they never said. */
function said(matches: TrackerMatches | undefined, email: string): string | null | undefined {
  return matches?.[email.toLowerCase()];
}

/** Who the person is on the chart: the tracker person they said, else the team's member with their email; null: nobody. */
export function personOnChart(matches: TrackerMatches | undefined, team: Team, email: string): string | null {
  return said(matches, email) ?? memberByEmail(team, email);
}

/** Whether the person is still to be asked: they never said, and the team names nobody by their email. */
export function isUnmatched(matches: TrackerMatches | undefined, team: Team, email: string): boolean {
  return said(matches, email) === undefined && memberByEmail(team, email) === null;
}

/** The workspace with this person matched to this tracker person (null: to nobody), the other matches kept. */
export function withMatch(held: Workspace, email: string, person: string | null): Workspace {
  const matches = { ...held.settings.matches, [email.toLowerCase()]: person };
  return { ...held, settings: { ...held.settings, matches } };
}
