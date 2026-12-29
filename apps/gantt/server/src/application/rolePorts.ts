// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the roles of the workspaces are kept in. */
import type { Role, WorkspaceMember } from '@vikha/domain';
import type { RoleAsked, RoleChanged } from '../domain/changingRoles.ts';

/** The roles a workspace keeps and its members, as they stand when a change of a role is judged. */
export interface RolesHeld {
  readonly roles: readonly Role[];
  readonly members: readonly WorkspaceMember[];
}

/** A change of a role: who makes it, by their email, through which agent (null: by themselves), what is said of it. */
export interface RoleChange {
  readonly by: string;
  readonly agent: string | null;
  readonly action: RoleAsked['action'];
  readonly summary: string;
  readonly comment: string;
  /** What the change leaves, judged on what is kept then; what it throws keeps nothing. */
  readonly judge: (held: RolesHeld) => RoleChanged;
}

/** The roles the workspaces keep: the ready ones each changed, and those of its own. */
export interface RolesStore {
  /** The roles this workspace keeps, by their ids. */
  kept(workspace: string): Promise<Role[]>;
  /**
   * Keep the change with the seats it moves and its line in the history, all or nothing: the role as it is after.
   *
   * @remarks
   * Of two changes at once, of roles or of members, the second is judged on what the first left.
   *
   * @throws what the change's judgement throws, with nothing kept.
   */
  change(workspace: string, change: RoleChange): Promise<Role>;
}
