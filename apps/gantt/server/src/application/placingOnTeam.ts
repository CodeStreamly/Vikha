// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whoever works in a workspace a person made, its owner or a member who joined it, put on its team when they come in and
 * are off it (`domain/teamPlace.ts`).
 *
 * @security who is on the team - whether the person is of the workspace is read from its members, never from what they
 * send
 */
import { calledBy, type Newcomer } from '../domain/newcomers.ts';
import { hasCard, isOffTeam, placedOnTeam, worksIn } from '../domain/teamPlace.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { CopyWorkspace } from './workspace.ts';

/** The workspace a person comes into, and who is of it. */
interface Coming {
  readonly workspace: Pick<CopyWorkspace, 'held' | 'edit'>;
  readonly team: Pick<TeamAccess, 'memberOf' | 'roles'>;
}

/**
 * This person came into the workspace held: off the team where they are to be on it, they are put there, logged.
 *
 * @remarks
 * The members are read only for one who is off it, so somebody with a place costs neither a query nor a save.
 */
export async function placeOnTeam({ workspace, team }: Coming, person: Newcomer): Promise<void> {
  const held = workspace.held();
  if (held === null || !isOffTeam(held, person)) return;
  const [member, roles] = await Promise.all([team.memberOf(person.email), team.roles()]);
  if (member === null || !worksIn(roles, member)) return;
  const name = calledBy(person);
  const who = member.role === 'owner' ? `The owner, ${name},` : `${name}, invited,`;
  const summary = hasCard(held, person) ? `${name} signs in with another address now` : `${who} is on the team`;
  await workspace.edit(placedOnTeam(person), { by: person.email, comment: '', summary });
}
