// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's use cases: open the chart, and refresh it.
 *
 * @remarks
 * Opening pulls the tasks. If the pull fails, the last plan the server built is shown with the strip «refreshFailed»;
 * with neither, the page shows its error state. Refresh and retry return what GanttApp's `onRefresh` resolves to.
 */
import type { GanttLoadResult } from '../../../design-system/index.d.ts';
import { prepare } from '../domain/plan.ts';
import type { ServerPlan } from '../domain/plan.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter, PlanSource } from './ports.ts';

/** What GanttApp shows in place of the chart, if anything: the chart itself, the empty state, the error state. */
type DataState = 'ready' | 'empty' | 'error';

/** The strip above the chart: none, or the notice that the pull failed and the last plan is shown. */
type Strip = '' | 'refreshFailed';

/** The chart as opened: the plan (null when there is none), the strip above it, and the state GanttApp shows. */
export interface Opened {
  readonly plan: ServerPlan | null;
  readonly strip: Strip;
  readonly state: DataState;
}

function stateOf(plan: ServerPlan): DataState {
  return plan.items.length > 0 ? 'ready' : 'empty';
}

/**
 * Open the chart: pull the tasks; on failure fall back to the last plan; with neither, the error state.
 *
 * @remarks
 * Each failure goes to the reporter before the fallback, so the page shows what it can and nothing is lost.
 */
export async function open(source: PlanSource, reporter: ErrorReporter): Promise<Opened> {
  const fresh = await orReported(() => source.refresh(), reporter, { action: 'refresh the plan' });
  if (fresh !== null) return { plan: fresh, strip: '', state: stateOf(fresh) };
  const last = await orReported(() => source.last(), reporter, { action: 'read the last plan' });
  return last === null
    ? { plan: null, strip: '', state: 'error' }
    : { plan: last, strip: 'refreshFailed', state: stateOf(last) };
}

/**
 * Refresh (and retry): pull the tasks and hand GanttApp the new plan.
 *
 * @remarks
 * The plan carries its own times (`asOf`, `paymentsAsOf`). Rejects when the pull fails, so GanttApp keeps the plan it
 * has.
 */
export async function refresh(source: PlanSource): Promise<GanttLoadResult> {
  return { data: prepare(await source.refresh()) };
}
