// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The example a workspace started from, deleted: the workspace after it is one a person made, connected to what it
 * was, with its owner alone on the team.
 *
 * @remarks
 * The owner keeps their place on the team, so the history of the records they added still names them and they can
 * change those records; the time off is the example's, and goes with the invented people. Who said they are which of
 * the example's people (`trackerMatch.ts`) goes with those people.
 */
import { RefusedError } from './recording.ts';
import type { TeamToml } from './team.ts';
import { NotOwnerError, originOf, roleIn, type WorkspaceSettings } from './workspace.ts';
import type { WorkspaceEdit } from './workspaceChange.ts';

/** Whether the workspace still holds the example it started from. */
export function holdsExample(settings: WorkspaceSettings): boolean {
  return originOf(settings) === 'demo';
}

/** The team with its owner alone, none of the example's time off theirs. */
function ownerAlone(team: TeamToml, owner: string | undefined): TeamToml {
  const people = (team.person ?? []).filter((person) => person.email?.toLowerCase() === owner);
  return { ...team, person: people.map((person) => ({ ...person, away: [] })) };
}

/**
 * The example deleted by the person with this email, as an edit of the workspace.
 *
 * @throws NotOwnerError when they are not its owner; RefusedError when the workspace holds no example.
 */
export function exampleCleared(by: string): WorkspaceEdit {
  return (held) => {
    if (roleIn(held.settings, by) !== 'owner') {
      throw new NotOwnerError("Only the workspace's owner may delete its example");
    }
    if (!holdsExample(held.settings)) throw new RefusedError('This workspace holds no example');
    const { team = {}, owner } = held.settings;
    const settings = { ...held.settings, team: ownerAlone(team, owner), origin: 'made' as const };
    delete settings.madeOn;
    delete settings.caughtUpTo;
    delete settings.matches;
    return { ...held, settings };
  };
}
