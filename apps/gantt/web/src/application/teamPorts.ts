// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What «Team and access» needs from outside, which infrastructure implements: the workspace's members and its roles. */
import type { MemberRights, WorkspaceMember as KeptMember } from '@vikha/domain';
import type { AccessRole, MemberException, MemberRole, WorkspaceRole } from '../../../design-system/index.d.ts';

/** What a member was given, as the server tells it: the word they go by, their roles, and what is different for them. */
export interface GivenTold {
  readonly word: AccessRole;
  readonly roles: MemberRole[];
  readonly except: MemberException[];
  /** The role they had is gone, and none was given since. */
  readonly roleGone?: true;
}

/** Rights as the server keeps them, with what they were given; without it when the server tells no roles. */
export interface TeamRights extends MemberRights {
  readonly given?: GivenTold;
}

/** A member as the server keeps them, with what they were given. */
export interface TeamMember extends KeptMember, TeamRights {}

/** Everyone in the workspace, and its roles as far as the person is told of them; no roles from a server that keeps none. */
export interface TeamListed {
  readonly members: readonly TeamMember[];
  readonly roles?: WorkspaceRole[];
}

/** The workspace's members as the server keeps them: by email, with their place on the team when they have one. */
export interface MembersStore {
  /** Everyone in the workspace; rejects when the server cannot be reached or refuses. */
  list(): Promise<TeamListed>;
  /** Keep this person's role, rights and state, saying why; resolves with everyone after it, rejects as `list`. */
  save(member: KeptMember, note: string): Promise<TeamListed>;
}
