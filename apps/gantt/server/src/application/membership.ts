// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace as the switcher shows it to a person who is in it, as it is named by whoever makes it, and as they are told
 * of it.
 */
import { givenName, type Workspace } from '../domain/workspace.ts';
import { givenAddress } from '../domain/workspaceAddress.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { Addressed, AskedName, Membership } from './workspacePorts.ts';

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

/** The name and the address as they are kept (null: made from the name); refused when either is not one. */
export function namedAs({ name, address }: AskedName): AskedName {
  return { name: givenName(name), address: address === null ? null : givenAddress(address) };
}

/** The workspace as whoever made it is told of it. */
export function addressedAs({ id, name, address }: Workspace): Addressed {
  return { id, name, address };
}
