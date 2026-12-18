// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings as GanttApp's props: the setup its window shows, and the save that keeps it. */
import type { GanttAppProps, WorkspaceSetup } from '../../../design-system/index.d.ts';

/**
 * GanttApp's `workspaceSetup` and `onWorkspaceSave`, or none when there is no setup to show: GanttApp then offers no
 * «Workspace settings» in the workspace's menu.
 *
 * @remarks
 * GanttApp hides the save from one who may not edit the settings; the server refuses it anyway.
 */
export function workspaceSetupProps(
  setup: WorkspaceSetup | null,
  onSave: (next: WorkspaceSetup) => Promise<WorkspaceSetup>,
): Pick<GanttAppProps, 'workspaceSetup' | 'onWorkspaceSave'> {
  return setup === null ? {} : { workspaceSetup: setup, onWorkspaceSave: (next) => onSave(next) };
}
