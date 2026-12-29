// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Team and access» as GanttApp's props: who is in the workspace with their access, and the save that changes it. */
import type { GanttAppProps, GanttLoadResult, WorkspaceMember, WorkspaceRole } from '../../../design-system/index.d.ts';
import { openMembers, type MembersKeeper } from '../application/members.ts';
import type { ErrorReporter } from '../application/ports.ts';
import type { OnRoleSave } from '../application/roles.ts';

/** The members and their save, as they stand at a draw; null members when the server could not give them. */
export interface TeamState {
  readonly members: WorkspaceMember[] | null;
  /** The workspace's roles; null or absent from a server that keeps none. */
  readonly roles?: WorkspaceRole[] | null;
  /** The save of a role, handed on only while the server keeps them. */
  readonly onRoleSave?: OnRoleSave;
  readonly onMemberSave: NonNullable<GanttAppProps['onMemberSave']>;
  /** «Invite»: the people invited, each with the link to send them. */
  readonly onInvite?: NonNullable<GanttAppProps['onInvite']>;
  /** «Send again»: the person invited anew, with a new link. */
  readonly onInviteAgain?: NonNullable<GanttAppProps['onInviteAgain']>;
}

/** What of the team goes into the data GanttApp draws: nothing the server did not give. */
function dataOf({ members, roles = null }: TeamState): Pick<NonNullable<GanttAppProps['data']>, 'members' | 'roles'> {
  return { ...(members === null ? {} : { members }), ...(roles === null ? {} : { roles }) };
}

/**
 * GanttApp's props with the members and the roles in its data and their saves, or as they are when the server gave none.
 *
 * @remarks
 * GanttApp shows them in the workspace's settings window («Team and access»), where the owner changes them; what the
 * viewer may see and do is their own row's (`member`), read with the roles, so those go in with no list of members too.
 */
export function withMembers(props: GanttAppProps, team: TeamState): GanttAppProps {
  const { members, roles = null, onRoleSave, ...saves } = team;
  if (props.data === undefined || (members === null && roles === null)) return props;
  const drawn = { ...props, data: { ...props.data, ...dataOf(team) } };
  if (members === null) return drawn;
  return { ...drawn, ...saves, ...(roles === null || onRoleSave === undefined ? {} : { onRoleSave }) };
}

/** The refresh whose plan has the members and the roles the host has then, so it takes nobody's access off the page. */
export function refreshing(deps: {
  readonly onRefresh: () => Promise<GanttLoadResult>;
  readonly team: () => TeamState;
}): () => Promise<GanttLoadResult> {
  return async () => {
    const read = await deps.onRefresh();
    return { ...read, data: { ...read.data, ...dataOf(deps.team()) } };
  };
}

/** «Team and access» of an open page: when its first read is done, the members at each draw, and reading them again. */
export interface TeamHere {
  readonly opened: Promise<void>;
  readonly state: () => TeamState;
  /** Read the members again; what is returned shows them from the next draw on. */
  readonly again: () => Promise<() => void>;
}

/**
 * «Team and access» for this page: the members as last read or saved.
 *
 * @remarks
 * Whether they are read at all is `readsMembers`'s to say. A page opened without them never asks for them again: the
 * person may not see them, and the page loads again when that changes.
 */
export function openTeam(keeper: MembersKeeper, reporter: ErrorReporter, isRead: boolean): TeamHere {
  let members: WorkspaceMember[] | null = null;
  const onMemberSave: TeamState['onMemberSave'] = async (member, change) => {
    const saved = await keeper.save(member, change);
    members = await keeper.read();
    return saved;
  };
  const open = async (): Promise<void> => {
    if (isRead) members = await openMembers(keeper, reporter);
  };
  const again = async (): Promise<() => void> => {
    if (members === null) return () => undefined;
    const take = await keeper.again();
    return () => {
      members = take();
    };
  };
  return { opened: open(), state: () => ({ members, roles: keeper.roles(), onMemberSave }), again };
}
