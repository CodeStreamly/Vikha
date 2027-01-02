// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's workspaces as their list shows them: what it needs of each is read of all of them together, so that a list
 * of twelve asks the database no more often than a list of two.
 *
 * @security who is listed a workspace - each is judged by its own team's access, by the same rules as a request in it
 */
import { originOf } from '../domain/workspace.ts';
import type { ListedRead, SeatsRead, SeatsStore } from './listPorts.ts';
import { membershipOf } from './membership.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { CopyWorkspace } from './workspace.ts';
import type { ListedWorkspace } from './workspacePorts.ts';

/** Who is in the workspace held, as its rights guard finds them; by these seats, when they were read already. */
export type TeamOf = (
  held: CopyWorkspace,
  seats?: SeatsRead,
) => Pick<TeamAccess, 'memberOf' | 'wordOf' | 'members' | 'isNameShut'>;

/** What a person's list is made over. */
interface ListGround {
  /** The workspaces this server holds already, those not asked for too. */
  readonly opened: readonly CopyWorkspace[];
  /** The workspace with this id, held as it is kept now; null when there is none. */
  readonly of: (id: string) => Promise<CopyWorkspace | null>;
  readonly seats: SeatsStore;
  readonly teamOf: TeamOf;
}

/**
 * What the reading answers, and each of these workspaces that is at the very keeping read sure from the moment it was
 * asked: it is not asked about again on its own.
 */
async function readTogether(
  opened: ListGround['opened'],
  reading: () => ReturnType<SeatsStore['among']>,
): Promise<ReadonlyMap<string, ListedRead>> {
  const asked = opened.map((held) => [held.held()?.id ?? '', held.asking()] as const);
  const read = await reading();
  for (const [id, answer] of asked) answer(read.get(id)?.keeping ?? null);
  return read;
}

/** The workspaces with these ids as the person's list shows them, in this order: those they are an active member of. */
export async function listedOf(ids: readonly string[], email: string, ground: ListGround): Promise<ListedWorkspace[]> {
  const { opened, of, seats, teamOf } = ground;
  const read = await readTogether(opened, () => seats.among(ids, email.toLowerCase()));
  const found: (ListedWorkspace | null)[] = [];
  for (const id of ids) found.push(await listedIn(await of(id), email, { read: read.get(id), teamOf }));
  return found.filter((listed) => listed !== null);
}

/** The workspace held as the person's list shows it, by what was read of it; null for anyone but an active member. */
async function listedIn(
  held: CopyWorkspace | null,
  email: string,
  { read, teamOf }: Pick<ListGround, 'teamOf'> & { readonly read: ListedRead | undefined },
): Promise<ListedWorkspace | null> {
  const workspace = held?.held() ?? null;
  if (held === null || workspace === null || read === undefined) return null;
  const isFiled = originOf(workspace.settings) === 'environment';
  const team = teamOf(held, isFiled ? { ...read, team: await held.team() } : read);
  const membership = await membershipOf(workspace, team, email);
  if (membership === null) return null;
  const people = await team.members();
  return { ...membership, members: people.filter(({ state }) => state === 'active').length, lastIn: read.lastIn };
}
