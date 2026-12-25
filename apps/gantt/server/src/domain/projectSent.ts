// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The one project a page open from before the choice of several sends with a save, read as that page meant it.
 *
 * @remarks
 * Such a page shows the first of the projects chosen, or none where every one is, and sends it back with whatever else
 * was changed: taken as the choice, it would cut the others off. It goes no sooner than two weeks after the release that
 * brings `projects`.
 */
import type { TrackerProjects, WorkspaceChange } from '@vikha/domain';
import { settingsRunning, type Fixed } from './settingsRunning.ts';
import type { Workspace } from './workspace.ts';

/** A save as it is sent: `project` beside the list of it when the page sent the one project it knows. */
export type SentChange = Omit<WorkspaceChange, 'tracker'> & {
  readonly tracker: WorkspaceChange['tracker'] & { readonly project?: string };
};

/** Whether a page that knows one project may send this one with the choice left as it is. */
function isLeftAlone(project: string, running: TrackerProjects): boolean {
  return running === 'all' || running.includes(project);
}

/** The save as it was meant over the workspace held: its projects those running where the one sent says no others. */
export function asMeant({ tracker: sent, ...change }: SentChange, held: Workspace, fixed: Fixed): WorkspaceChange {
  const { project, ...tracker } = sent;
  const running = settingsRunning(held, fixed).tracker;
  const isKept = project !== undefined && tracker.site === running.site && isLeftAlone(project, running.projects);
  return { ...change, tracker: isKept ? { ...tracker, projects: running.projects } : tracker };
}
