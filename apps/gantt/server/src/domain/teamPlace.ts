// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A place on the team of a workspace a person made: whoever made it and whoever joined it to work there are its people,
 * so that work can be given to them, what they record names them, and they are shown by the name they chose.
 *
 * @remarks
 * A workspace is made with its maker on the team (`madeDraft`); an owner found off it, and a member, are put there when
 * they come in. Where tasks are pulled from a tracker a member may be one of the people it brings in, so they get no
 * place here unless the workspace keeps that they are none of them (`trackerMatch.ts`), which its owner alone may say
 * of themselves today. The people of a workspace drafted from the environment are its team file's, and the example
 * gives its maker a seat.
 *
 * @security who is on the team - a place is given to an active member alone, never to a client, by the address they
 * signed in with, and opens to them no more than what anybody of the team may do with their own records
 *
 * @knownIssue defect - a person with a card here who is also one of a tracker's people is on the chart twice: an owner
 * matched to one, or a member put here before the tracker was connected (#545)
 * @knownIssue scope - a member put here who is made a client later stays on the team, since nothing takes a person off it (#577)
 */
import { isClientMember, type Role, type WorkspaceMember } from '@vikha/domain';
import { cardOf, type Newcomer } from './newcomers.ts';
import { knownAs } from './ownerAddresses.ts';
import { teamFrom, type TeamPerson } from './team.ts';
import { isNobodyThere, personOnChart } from './trackerMatch.ts';
import { originOf, roleIn, type Workspace } from './workspace.ts';
import type { WorkspaceEdit } from './workspaceChange.ts';

/** An edit that may find its work done already: null then, and nothing is kept, a line of history neither. */
export type EditIfNeeded = (...args: Parameters<WorkspaceEdit>) => Workspace | null;

/** Whether tasks are pulled from a tracker here: its site, an account with its token, and a project of it are all set. */
function isTrackerRead({ settings: { tracker }, secrets }: Workspace): boolean {
  return ![tracker.site, tracker.email, secrets.trackerToken].includes('') && tracker.projects.length > 0;
}

/** Whether no tracker is to name this person first: they own the workspace, none is read, or they are nobody of it. */
function isNamedHere(held: Workspace, email: string): boolean {
  return roleIn(held.settings, email) === 'owner' || !isTrackerRead(held) || isNobodyThere(held.settings, email);
}

/** Whether a person made the workspace, nothing names this one on its chart, and it is for its team to name them. */
export function isOffTeam(held: Workspace, { email }: Newcomer): boolean {
  const { settings } = held;
  if (originOf(settings) !== 'made' || !isNamedHere(held, email)) return false;
  return personOnChart(settings, teamFrom(settings.team ?? {}), email) === null;
}

/** Whether this member is one of the team by the workspace's roles: let in and not left, and no client. */
export function worksIn(roles: readonly Role[], member: WorkspaceMember): boolean {
  return member.state === 'active' && !isClientMember(roles, member);
}

/** The person's card by the address the workspace knows them by. */
function cardIn({ settings }: Workspace, person: Newcomer): TeamPerson {
  return cardOf(person, knownAs(settings, person.email));
}

/** Whether the team has a card of this person's account already, by whatever address. */
export function hasCard(held: Workspace, person: Newcomer): boolean {
  const { account } = cardIn(held, person);
  return (held.settings.team?.person ?? []).some((card) => card.account === account);
}

/**
 * The person put on the team after whoever is on it, by the address the workspace knows them by; null when they are on it.
 *
 * @remarks
 * Whose account has another address now keeps their card, moved to it: one account is one person of the plan.
 */
export function placedOnTeam(person: Newcomer): EditIfNeeded {
  return (held) => {
    if (!isOffTeam(held, person)) return null;
    const { team = {} } = held.settings;
    const [cards, own] = [team.person ?? [], cardIn(held, person)];
    const moved = cards.map((card) => (card.account === own.account ? { ...card, email: own.email } : card));
    const people = hasCard(held, person) ? moved : [...cards, own];
    return { ...held, settings: { ...held.settings, team: { ...team, person: people } } };
  };
}
