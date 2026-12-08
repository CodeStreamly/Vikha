/**
 * The page's use cases: open the chart, and refresh it.
 *
 * @remarks
 * Opening pulls Jira. If the pull fails, the last plan the server built is shown with the strip «refreshFailed»;
 * with neither, the page shows its error state. Refresh and retry return what GanttApp's `onRefresh` resolves to.
 */
import type { GanttLoadResult } from '../../../design-system/index.d.ts';
import { prepare } from '../domain/plan.ts';
import type { ServerPlan } from '../domain/plan.ts';
import type { PlanSource } from './ports.ts';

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

/** Open the chart: pull Jira; on failure fall back to the last plan; with neither, the error state. */
export async function open(source: PlanSource): Promise<Opened> {
  try {
    const plan = await source.refresh();
    return { plan, strip: '', state: stateOf(plan) };
  } catch {
    try {
      const plan = await source.last();
      return { plan, strip: 'refreshFailed', state: stateOf(plan) };
    } catch {
      return { plan: null, strip: '', state: 'error' };
    }
  }
}

/**
 * Refresh (and retry): pull Jira and hand GanttApp the new plan.
 *
 * @remarks
 * The plan carries its own times (`asOf`, `paymentsAsOf`). Rejects when the pull fails, so GanttApp keeps the plan it
 * has.
 */
export async function refresh(source: PlanSource): Promise<GanttLoadResult> {
  return { data: prepare(await source.refresh()) };
}
