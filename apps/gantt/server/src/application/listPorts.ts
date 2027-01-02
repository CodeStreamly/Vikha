// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the list of a person's workspaces reads of them from outside, of all of them together. */
import type { Role, WorkspaceMember } from '@vikha/domain';
import type { Team } from '../domain/team.ts';

/** Who is in a workspace, as read: its team, its kept members by email, and the roles it keeps. */
export interface SeatsRead {
  readonly team: Team;
  readonly members: readonly WorkspaceMember[];
  readonly roles: readonly Role[];
}

/** What a person's list reads of one workspace. */
export interface ListedRead extends SeatsRead {
  /** Which of its keepings the workspace was at then (`KeptWorkspace`). */
  readonly keeping: string;
  /** The day the person last came into it, `YYYY-MM-DD` in its time zone; null when none is kept. */
  readonly lastIn: string | null;
}

/** The seats of many workspaces, read together. */
export interface SeatsStore {
  /**
   * What the list of the person with this email, lower case, reads of these workspaces, by their ids; one there is not
   * is left out.
   */
  among(workspaces: readonly string[], email: string): Promise<ReadonlyMap<string, ListedRead>>;
}
