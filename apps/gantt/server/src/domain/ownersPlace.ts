// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The owner's place on the team of a workspace a person made: whoever made it is one of its people, so that work can be
 * given to them and what they record names them.
 *
 * @remarks
 * A workspace is made with its maker on the team (`madeDraft`); an owner found off it is put there when they come in. The
 * people of a workspace drafted from the environment are its team file's, and the example gives its maker a seat.
 *
 * @knownIssue defect - an owner matched to one of a tracker's people is on the chart twice, by their card here and as
 * that person (#545)
 */
import { cardOf, type Newcomer } from './newcomers.ts';
import { knownAs } from './ownerAddresses.ts';
import { teamFrom } from './team.ts';
import { personOnChart } from './trackerMatch.ts';
import { originOf, roleIn, type Workspace } from './workspace.ts';
import type { WorkspaceEdit } from './workspaceChange.ts';

/** An edit that may find its work done already: null then, and nothing is kept, a line of history neither. */
export type EditIfNeeded = (...args: Parameters<WorkspaceEdit>) => Workspace | null;

/** Whether this person coming in owns the workspace, a person made it, and nothing names them on its chart. */
export function isOwnerOff({ settings }: Workspace, { email }: Newcomer): boolean {
  if (originOf(settings) !== 'made' || roleIn(settings, email) !== 'owner') return false;
  return personOnChart(settings, teamFrom(settings.team ?? {}), email) === null;
}

/** The owner put on the team after whoever is on it, by the address that owns the workspace; null when they are on it. */
export function ownerPlaced(owner: Newcomer): EditIfNeeded {
  return (held) => {
    if (!isOwnerOff(held, owner)) return null;
    const { team = {} } = held.settings;
    const person = [...(team.person ?? []), cardOf(owner, knownAs(held.settings, owner.email))];
    return { ...held, settings: { ...held.settings, team: { ...team, person } } };
  };
}
