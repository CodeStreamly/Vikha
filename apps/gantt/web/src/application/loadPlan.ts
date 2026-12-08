/**
 * The page's use cases: open the chart, and refresh it.
 *
 * @remarks
 * Opening pulls Jira. If the pull fails, the last plan the server built is shown with the strip «refreshFailed»;
 * with neither, the page shows its error state. Refresh and retry return what GanttApp's `onRefresh` resolves to
 * (asked of Design on 3 Dec 2026, dialogs/ask-2026-12-03-live-refresh.json).
 * @module
 */
import type { GanttLoadResult } from '../../../design-system/index.d.ts';
import { prepare } from '../domain/plan.ts';
import type { ServerPlan } from '../domain/plan.ts';
import type { PlanSource } from './ports.ts';

type DataState = 'ready' | 'empty' | 'error';
type Strip = '' | 'refreshFailed';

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

/** Refresh (and retry): pull Jira and hand GanttApp the new plan; its times travel in the plan (asOf,
 * paymentsAsOf). Rejects when the pull fails. */
export async function refresh(source: PlanSource): Promise<GanttLoadResult> {
  return { data: prepare(await source.refresh()) };
}
