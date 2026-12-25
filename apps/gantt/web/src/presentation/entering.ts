// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who enters a change in a workspace whose plan has nobody on it, as GanttApp is told it: the person signed in, by name.
 *
 * @remarks
 * GanttApp asks one who is off the team to choose themself out of the plan's people, and saves nothing until they do.
 * The server records what such a workspace can save by the sign-in, whatever name the page sends.
 */
import type { GanttAppProps, GanttLoadResult } from '../../../design-system/index.d.ts';
import type { Opened } from '../application/loadPlan.ts';
import type { SignedInHere } from './signedIn.ts';

/** What the page shows at a draw: the plan opened, who is signed in, and the same draw once more. */
interface Shown {
  readonly opened: Opened | 'loading';
  readonly signedIn: SignedInHere | null;
  readonly redraw: () => void;
}

/** Whether there is somebody to choose, watched while the page is open. */
interface EnteringWatch {
  /** The refresh: the first people it brings draw the page again, so GanttApp asks from then on. */
  readonly refreshing: <R extends GanttLoadResult>(refresh: () => Promise<R>) => () => Promise<R>;
  /** The person signed in as who enters, still looking as their address; nothing while GanttApp is to ask or knows. */
  readonly props: (shown: Shown) => Pick<GanttAppProps, 'author' | 'viewer'>;
}

/** Whether the plan was read and has nobody on it. */
function hasNobody(opened: Opened | 'loading'): boolean {
  return opened !== 'loading' && opened.plan?.people.length === 0;
}

/**
 * Watch whether the plan has anybody to choose as who enters: as it opened, then as a refresh since brought it.
 *
 * @invariant Nobody is named before the plan is read: GanttApp keeps the name it is mounted with.
 * @knownIssue design - once told who enters, GanttApp no longer says under «You» that the workspace is theirs, or that
 * they are not on the team yet (#265)
 */
export function watchingEntering(): EnteringWatch {
  let isAnyoneBrought = false;
  let lastDraw: readonly (() => void)[] = [];
  return {
    refreshing: (refresh) => async () => {
      const read = await refresh();
      if (read.data.people.length > 0) {
        isAnyoneBrought = true;
        for (const again of lastDraw) again();
      }
      return read;
    },
    props: ({ opened, signedIn, redraw }) => {
      lastDraw = [];
      if (signedIn?.member !== null || isAnyoneBrought || !hasNobody(opened)) return {};
      lastDraw = [redraw];
      return { author: signedIn.name, ...(signedIn.email === null ? {} : { viewer: signedIn.email }) };
    },
  };
}
