// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings as GanttApp's props: the setup its window shows, and the save that keeps it. */
import type { WorkspaceWhy } from '@vikha/domain';
import type { GanttAppProps, WorkspaceSetup } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { openWorkspaceSetup, type WorkspaceSetupKeeper } from '../application/workspaceSetup.ts';

/**
 * GanttApp's `workspaceSetup` and `onWorkspaceSave`, or none when there is no setup to show: GanttApp then offers no
 * «Workspace settings» in the workspace's menu.
 *
 * @remarks
 * GanttApp hides the save from one who may not edit the settings; the server refuses it anyway. The save carries the
 * person's comment and what it changed, for the settings' history; who made it is the server's to know.
 */
export function workspaceSetupProps(
  setup: WorkspaceSetup | null,
  onSave: (next: WorkspaceSetup, why: WorkspaceWhy) => Promise<WorkspaceSetup>,
): Pick<GanttAppProps, 'workspaceSetup' | 'onWorkspaceSave'> {
  if (setup === null) return {};
  return {
    workspaceSetup: setup,
    onWorkspaceSave: (next, { comment, summary }) => onSave(next, { comment, summary }),
  };
}

/** The workspace's settings window of an open page: when its first read is done, and its props at each draw. */
interface SetupHere {
  readonly opened: Promise<void>;
  readonly props: () => ReturnType<typeof workspaceSetupProps>;
}

/** The workspace's settings window for this page: the setup as last read or saved. */
export function openSetup(keeper: WorkspaceSetupKeeper, reporter: ErrorReporter): SetupHere {
  const opened = openWorkspaceSetup(keeper, reporter);
  return { opened, props: () => workspaceSetupProps(keeper.shown(), (next, why) => keeper.save(next, why)) };
}
