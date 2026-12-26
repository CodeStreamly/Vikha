// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the workspace has a task tracker connected, as GanttApp is told it: an empty plan without one is ready for a
 * project made in Vikha itself.
 */
import type { GanttAppProps, GanttLoadResult } from '../../../design-system/index.d.ts';
import type { Opened } from '../application/loadPlan.ts';
import { NotConnectedError } from '../application/ports.ts';

/** The workspace's settings window's props, as the host has them at a draw. */
type SetupProps = Pick<GanttAppProps, 'workspaceSetup' | 'onWorkspaceSave'>;

/** Whether a tracker is connected, and where the work is kept while none is. */
type TrackerProps = Pick<GanttAppProps, 'tasksIn'> & { trackerConnected: boolean };

/** What is known of the tracker while the page is open. */
interface TrackerWatch {
  /** The refresh, each answer heard: a plan says one is connected, a {@link NotConnectedError} that none is. */
  readonly refreshing: (refresh: () => Promise<GanttLoadResult>) => () => Promise<GanttLoadResult>;
  /** The settings window's props at this draw, a save drawing the page again, and whether a tracker is connected. */
  readonly props: (opened: Opened | 'loading', setup: SetupProps, redraw: () => void) => SetupProps & TrackerProps;
}

/**
 * What GanttApp is told: with no tracker the projects are made in Vikha, so its empty pages offer «New project».
 *
 * @knownIssue design - the empty page still says the choice is changed in the settings, though it is each project that
 * says where its tasks are kept, and it no longer leads to connecting a tracker (#729)
 */
function trackerProps(isConnected: boolean): TrackerProps {
  return isConnected ? { trackerConnected: true } : { trackerConnected: false, tasksIn: 'vikha' };
}

/** Whether the settings hold a whole tracker account: every part a pull needs. */
function hasAccount({ workspaceSetup }: SetupProps): boolean {
  if (!workspaceSetup) return false;
  const { jira } = workspaceSetup;
  return [jira.site, jira.email, jira.projects?.length, jira.tokenSet].every(Boolean);
}

/**
 * Watch whether a tracker is connected: as the plan opened, then as the last refresh said, or once the settings hold
 * an account; the last draw's `redraw` draws the page again when that may have changed.
 */
export function watchingTracker(): TrackerWatch {
  let isHeard: boolean | null = null;
  let lastDraw: readonly (() => void)[] = [];
  const hear = (isConnected: boolean): void => {
    const isNews = isHeard !== isConnected;
    isHeard = isConnected;
    if (isNews) for (const again of lastDraw) again();
  };
  return {
    refreshing: (refresh) => async () => {
      try {
        const read = await refresh();
        hear(true);
        return read;
      } catch (error: unknown) {
        if (error instanceof NotConnectedError) hear(false);
        throw error;
      }
    },
    props: (opened, setup, redraw) => {
      lastDraw = [redraw];
      const isFound = opened === 'loading' || opened.connected !== false;
      return { ...redrawnOnSave(setup, redraw), ...trackerProps((isHeard ?? isFound) || hasAccount(setup)) };
    },
  };
}

/** The settings window's props whose save, once kept, draws the page again: it may have connected a tracker. */
function redrawnOnSave(setup: SetupProps, redraw: () => void): SetupProps {
  const { onWorkspaceSave } = setup;
  if (!onWorkspaceSave) return setup;
  return {
    ...setup,
    onWorkspaceSave: async (next, change) => {
      const saved = await onWorkspaceSave(next, change);
      redraw();
      return saved;
    },
  };
}
