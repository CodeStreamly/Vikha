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
import { NotConnectedError, type ErrorReporter, type PlanSource } from './ports.ts';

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

/** What the pull gave: the new plan, or why there is none. */
interface Pulled {
  readonly plan: ServerPlan | null;
  readonly error: unknown;
}

function stateOf(plan: ServerPlan): DataState {
  return plan.items.length > 0 ? 'ready' : 'empty';
}

/**
 * Open the chart: pull the tasks; on failure fall back to the last plan; with neither, the error state.
 *
 * @remarks
 * Each failure goes to the reporter before the fallback, so the page shows what it can and nothing is lost. A
 * workspace with no task source connected is no failure: its last plan is shown with no strip, and nothing is reported.
 *
 * @knownIssue design - with no task source connected Refresh still gets GanttApp's «Couldn't refresh» strip, since
 * the page does not answer `{notConnected: true}` yet; the design's answer (StatusStrip `noTracker`, GanttNotConnected)
 * is built next (#268)
 */
export async function open(source: PlanSource, reporter: ErrorReporter): Promise<Opened> {
  const pulled = await source.refresh().then(
    (plan): Pulled => ({ plan, error: null }),
    (error: unknown): Pulled => ({ plan: null, error }),
  );
  if (pulled.plan !== null) return { plan: pulled.plan, strip: '', state: stateOf(pulled.plan) };
  const isConnected = !(pulled.error instanceof NotConnectedError);
  if (isConnected) reporter.report(pulled.error, { action: 'refresh the plan' });
  const last = await orReported(() => source.last(), reporter, { action: 'read the last plan' });
  if (last === null) return { plan: null, strip: '', state: 'error' };
  return { plan: last, strip: isConnected ? 'refreshFailed' : '', state: stateOf(last) };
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
