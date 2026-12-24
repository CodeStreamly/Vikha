// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Team and access» as GanttApp's props: who is in the workspace with their access, and the save that changes it. */
import type { GanttAppProps, GanttLoadResult, WorkspaceMember } from '../../../design-system/index.d.ts';
import { openMembers, type MembersKeeper } from '../application/members.ts';
import type { ErrorReporter } from '../application/ports.ts';

/** The members and their save, as they stand at a draw; null members when the server could not give them. */
export interface TeamState {
  readonly members: WorkspaceMember[] | null;
  readonly onMemberSave: NonNullable<GanttAppProps['onMemberSave']>;
  /** «Invite»: the people invited, each with the link to send them. */
  readonly onInvite?: NonNullable<GanttAppProps['onInvite']>;
  /** «Send again»: the person invited anew, with a new link. */
  readonly onInviteAgain?: NonNullable<GanttAppProps['onInviteAgain']>;
}

/**
 * GanttApp's props with the members in its data and their save, or as they are when the server gave none.
 *
 * @remarks
 * GanttApp narrows what the viewer sees by the members (the viewer found by `author`); without a list the workspace is
 * its owner's alone, so a list the server could not give leaves the props untouched rather than empty. GanttApp shows
 * them in the workspace's settings window («Team and access»), where the owner changes them.
 */
export function withMembers(props: GanttAppProps, team: TeamState): GanttAppProps {
  if (team.members === null || props.data === undefined) return props;
  const { members, ...changes } = team;
  return { ...props, ...changes, data: { ...props.data, members } };
}

/** The refresh whose plan has the members the host has then, so a refresh takes nobody's access off the page. */
export function refreshing(deps: {
  readonly onRefresh: () => Promise<GanttLoadResult>;
  readonly team: () => TeamState;
}): () => Promise<GanttLoadResult> {
  return async () => {
    const read = await deps.onRefresh();
    const { members } = deps.team();
    return members === null ? read : { ...read, data: { ...read.data, members } };
  };
}

/** «Team and access» of an open page: when its first read is done, the members at each draw, and reading them again. */
interface TeamHere {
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
  return { opened: open(), state: () => ({ members, onMemberSave }), again };
}
