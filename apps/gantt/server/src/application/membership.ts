// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace as the switcher shows it to a person who is in it, and as whoever made it is told of it.
 */
import type { WorkspaceMember } from '@vikha/domain';
import type { Workspace } from '../domain/workspace.ts';
import type { Addressed, Membership } from './workspacePorts.ts';

/** The workspace and the person's role in it, by their record there; null for anyone but an active member. */
export function membershipOf(workspace: Workspace, member: WorkspaceMember | null): Membership | null {
  if (member?.state !== 'active') return null;
  const { id, name, address, settings } = workspace;
  return { id, name, address, logo: settings.logo ?? null, role: member.role };
}

/** The workspace as whoever made it is told of it. */
export function addressedAs({ id, name, address }: Workspace): Addressed {
  return { id, name, address };
}
