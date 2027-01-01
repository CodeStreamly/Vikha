// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as GanttApp's props: the setup its page shows, the save that keeps it, and what its owner
 * alone does there: deleting the example it started from, and the workspace itself; the team's calendar connected, and
 * the tracker's connection tested.
 */
import type { OfferedCalendars, WorkspaceWhy } from '@vikha/domain';
import type { GanttAppProps, WorkspaceSetup } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { openWorkspaceSetup, type WorkspaceSetupKeeper } from '../application/workspaceSetup.ts';

/** The settings GanttApp's window shows, and the save that keeps them, as this page hands them: the setup itself or none. */
export type SetupProps = Pick<GanttAppProps, 'onWorkspaceSave'> & { workspaceSetup?: WorkspaceSetup | null };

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
): SetupProps {
  if (setup === null) return {};
  return {
    workspaceSetup: setup,
    onWorkspaceSave: (next, { comment, summary }) => onSave(next, { comment, summary }),
  };
}

/**
 * What the owner's acts go through: whether the workspace is the copy's last, asked as its delete opens; the delete by
 * its name, after which the page leaves it; and a redraw.
 */
export interface OwnerActs {
  readonly ask: NonNullable<GanttAppProps['onWorkspaceDeleteAsk']>;
  readonly remove: NonNullable<GanttAppProps['onWorkspaceDelete']>;
  readonly redraw: () => void;
}

/** GanttApp's props for the owner's acts. */
type OwnerProps = Pick<GanttAppProps, 'onWorkspaceDelete' | 'onWorkspaceDeleteAsk' | 'onExampleDelete'>;

/** The owner's acts: the workspace's delete, and the example's while it is there; none for anybody else (null). */
function ownerProps(keeper: WorkspaceSetupKeeper, owner: OwnerActs | null): OwnerProps {
  if (owner === null) return {};
  return {
    onWorkspaceDelete: owner.remove,
    onWorkspaceDeleteAsk: owner.ask,
    ...(keeper.holdsExample() ? { onExampleDelete: () => keeper.clearExample().then(owner.redraw) } : {}),
  };
}

/** GanttApp's prop that connects the team's calendar. */
type CalendarProps = Pick<GanttAppProps, 'onTeamCalendar'>;

/** Connecting the team's calendar through `letIn`; not offered where the copy connects none. */
function calendarProps(keeper: WorkspaceSetupKeeper, letIn: SetupActs['letIn']): CalendarProps {
  if (letIn === undefined || !keeper.connectsCalendar()) return {};
  return {
    onTeamCalendar: async () => {
      const { account, calendars } = await keeper.connectCalendar(letIn);
      return { account, calendars: [...calendars] };
    },
  };
}

/** GanttApp's prop that tests the tracker's connection. */
type TrackerProps = Pick<GanttAppProps, 'onTestJira'>;

/** Testing the tracker's connection, the token kept tried when none is typed; not offered while no setup is shown. */
function trackerProps(keeper: WorkspaceSetupKeeper): TrackerProps {
  if (keeper.shown() === null) return {};
  return {
    onTestJira: async ({ site, email, token = '' }) => {
      const { who, projects } = await keeper.checkTracker({ site, email, token: token === '' ? null : token });
      return { who, projects: [...projects] };
    },
  };
}

/** What is done from the settings beside their save: the owner's acts (null for a member), an account let in to its calendars. */
interface SetupActs {
  readonly owner?: OwnerActs | null;
  readonly letIn?: () => Promise<OfferedCalendars>;
}

/** GanttApp's props for what is done from the settings beside their save. */
type ActProps = OwnerProps & CalendarProps & TrackerProps;

/** The workspace's settings of an open page: when their first read is done, and their props at each draw. */
interface SetupHere {
  readonly opened: Promise<void>;
  readonly props: () => ReturnType<typeof workspaceSetupProps> & ActProps;
}

/** The workspace's settings for this page, as last read or saved, with what is done from them. */
export function openSetup(
  keeper: WorkspaceSetupKeeper,
  reporter: ErrorReporter,
  { owner = null, letIn }: SetupActs = {},
): SetupHere {
  const opened = openWorkspaceSetup(keeper, reporter);
  const save = (next: WorkspaceSetup, why: WorkspaceWhy): Promise<WorkspaceSetup> => keeper.save(next, why);
  const acts = (): ActProps => ({
    ...ownerProps(keeper, owner),
    ...calendarProps(keeper, letIn),
    ...trackerProps(keeper),
  });
  return { opened, props: () => ({ ...workspaceSetupProps(keeper.shown(), save), ...acts() }) };
}
