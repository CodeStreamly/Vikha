// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace as the switcher shows it to a person who is in it, and as whoever made it is told of it.
 */
import type { Workspace } from '../domain/workspace.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { Addressed, Membership } from './workspacePorts.ts';

/** The workspace and the word of the person's place in it, by their record there; null for anyone but an active member. */
export async function membershipOf(
  workspace: Workspace,
  team: Pick<TeamAccess, 'memberOf' | 'wordOf'>,
  email: string,
): Promise<Membership | null> {
  const member = await team.memberOf(email);
  if (member?.state !== 'active') return null;
  const { id, name, address, settings } = workspace;
  return { id, name, address, logo: settings.logo ?? null, role: await team.wordOf(member) };
}

/** The workspace as whoever made it is told of it. */
export function addressedAs({ id, name, address }: Workspace): Addressed {
  return { id, name, address };
}
