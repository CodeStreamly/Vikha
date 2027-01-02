// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The open page read again after a change: the plan as last built, the settings, the members, the workspace's settings,
 * the copy's sign-in, where problems go and the workspaces entered, all shown in one draw or none; and when the tasks
 * were last read, shown over the same plan with nothing read.
 */
import type { ReadAgain } from './changes.ts';
import { openedAgain, type Opened } from './loadPlan.ts';
import type { OwnTasksKeeper } from './ownTasks.ts';
import type { PlanSource, SharedSettings } from './ports.ts';
import type { ProblemsKeeper } from './problems.ts';
import type { SettingsKeeper } from './settings.ts';
import type { EnteredWorkspaces } from './enteredWorkspaces.ts';
import type { WorkspaceSetupKeeper } from './workspaceSetup.ts';

/** A state of the page: the plan as opened, and the settings GanttApp was last handed (null: this browser's own). */
export type PageState = readonly [opened: Opened, settings: Partial<SharedSettings> | null];

/** The page's parts, each read again apart from being shown, and the draw that shows them. */
interface PageParts {
  readonly plan: Pick<PlanSource, 'last'>;
  readonly tasks: Pick<OwnTasksKeeper, 'settled'>;
  readonly settings: Pick<SettingsKeeper, 'again'>;
  readonly team: { again(): Promise<() => void> };
  readonly setup: Pick<WorkspaceSetupKeeper, 'again'>;
  readonly copySignIn: { again(): Promise<() => void> };
  readonly problems: Pick<ProblemsKeeper, 'again'>;
  readonly workspaces: Pick<EnteredWorkspaces, 'again'>;
  readonly draw: (...state: PageState) => void;
}

/** The page's parts read again, and a later moment of the last pull shown over them. */
interface Rereading {
  readonly read: () => Promise<ReadAgain>;
  readonly showReadAt: (readAt: string) => Promise<void>;
}

/**
 * Reads the page's parts again, from the state it started in on.
 *
 * @remarks
 * The plan is the one last built: the tracker is never pulled. What is read around a save of a task is not shown. The
 * workspaces are read last, so a workspace switched in another tab during the reads is seen. The settings are handed to
 * GanttApp as another object only when they changed, as it takes each new one over its own.
 *
 * GanttApp takes when the tasks were last read with a new plan alone, and drops for it what was saved on the page since
 * the one before: so where a task was saved the moment is left to the next beat, which finds the save told as a change
 * and read, or refused.
 */
export function rereading(parts: PageParts, started: PageState): Rereading {
  let [opened, settings] = started;
  let isSavedSince = (): boolean => false;
  const read = async (): Promise<ReadAgain> => {
    const isOvertaken = await parts.tasks.settled();
    const [plan, takeSettings, takeTeam, takeSetup, takeSignIn, takeProblems] = await Promise.all([
      parts.plan.last(),
      parts.settings.again(),
      parts.team.again(),
      parts.setup.again(),
      parts.copySignIn.again(),
      parts.problems.again(),
    ]);
    const workspaces = await parts.workspaces.again();
    const take = (): boolean => {
      if (isOvertaken()) return false;
      const taken = takeSettings();
      if (taken === 'overtaken') return false;
      if (taken !== 'unchanged') settings = taken;
      for (const takePart of [takeTeam, takeSetup, takeSignIn, takeProblems]) takePart();
      workspaces.take();
      opened = openedAgain(opened, plan);
      isSavedSince = isOvertaken;
      parts.draw(opened, settings);
      return true;
    };
    return { isElsewhere: workspaces.isElsewhere, take };
  };
  const showReadAt = async (readAt: string): Promise<void> => {
    if (opened.plan === null || opened.plan.asOf === readAt) return;
    if (isSavedSince()) {
      isSavedSince = await parts.tasks.settled();
      return;
    }
    opened = openedAgain(opened, { ...opened.plan, asOf: readAt });
    parts.draw(opened, settings);
  };
  return { read, showReadAt };
}
