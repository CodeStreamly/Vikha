// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Team and access» as GanttApp's props: who is in the workspace with their access, and the save that changes it. */
import type { GanttAppProps, WorkspaceMember } from '../../../design-system/index.d.ts';

/** The members and their save, as they stand at a draw; null members when the server could not give them. */
export interface TeamState {
  readonly members: WorkspaceMember[] | null;
  readonly onMemberSave: NonNullable<GanttAppProps['onMemberSave']>;
}

/**
 * GanttApp's props with the members in its data and their save, or as they are when the server gave none.
 *
 * @remarks
 * GanttApp narrows what the viewer sees by the members (the viewer found by `author`); without a list the workspace is
 * its owner's alone, so a list the server could not give leaves the props untouched rather than empty.
 *
 * @knownIssue scope - the design system shows «Team and access» inside the workspace settings window, which the page
 * does not open yet; until it does, the members only narrow what the viewer sees and nobody edits them on the page.
 */
export function withMembers(props: GanttAppProps, team: TeamState): GanttAppProps {
  if (team.members === null || props.data === undefined) return props;
  return { ...props, data: { ...props.data, members: team.members }, onMemberSave: team.onMemberSave };
}
