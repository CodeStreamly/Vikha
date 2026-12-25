// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How fresh the tasks are, as GanttApp is told it: the time now on the clock the plan's times are written by, and why
 * the last pull failed.
 *
 * @remarks
 * GanttApp counts the age, holds it to the workspace's threshold and draws the strip itself.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import type { PlanSync } from '@vikha/domain';
import type { Opened, Refreshed } from '../application/loadPlan.ts';
import { minuteIn } from '../domain/wallClock.ts';

/** What is known of the pulls while the page is open. */
interface FreshnessWatch {
  /** The refresh, how the pulls go heard from each plan it brings. */
  readonly refreshing: (refresh: () => Promise<Refreshed>) => () => Promise<Refreshed>;
  /**
   * Where the tasks come from, the time now and the last failure at this draw; none where nothing can go stale (no
   * tracker, the demo).
   */
  readonly props: (opened: Opened | 'loading') => Pick<GanttAppProps, 'taskSource' | 'now' | 'syncError'>;
}

/**
 * Why the last pull failed: its kind, which GanttApp says in the person's language, beside the server's words.
 *
 * @knownIssue design - GanttApp has no words of its own for `part`, a pull that read some of the chosen projects, and
 * draws nothing of it while the data is fresh (#410)
 */
function whyFailed({ failure, error }: PlanSync): NonNullable<GanttAppProps['syncError']> | null {
  if (failure === undefined) return error ?? null;
  return { kind: failure, message: error ?? null };
}

/** Watch how the pulls go: as the plan opened last says, or a refresh since it. */
export function watchingFreshness(clock: () => Date): FreshnessWatch {
  let shown: Opened | 'loading' = 'loading';
  let refreshed: Refreshed | null = null;
  return {
    refreshing: (refresh) => async () => {
      refreshed = await refresh();
      return refreshed;
    },
    props: (opened) => {
      if (opened !== shown) refreshed = null;
      shown = opened;
      const plan = opened === 'loading' ? null : opened.plan;
      const { sync } = refreshed ?? plan ?? {};
      if (sync === undefined) return {};
      return { taskSource: sync.source, now: minuteIn(clock(), sync.timezone), syncError: whyFailed(sync) };
    },
  };
}
