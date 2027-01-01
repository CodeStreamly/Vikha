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
import { orReported } from './fallback.ts';
import {
  NotConnectedError,
  ServerFailureError,
  type ErrorReporter,
  type PlanSource,
  type PulledPlan,
} from './ports.ts';

/** The strip above the chart: none, or the notice that the pull failed and the last plan is shown. */
type Strip = '' | 'refreshFailed';

/**
 * The chart as opened: the plan with the strip above it and the state GanttApp shows (the chart, or the empty state);
 * or, with no plan, the error state with the failed pull's request code and its fixed kind (null when it answered none).
 *
 * @remarks
 * `connected` is false when the pull found no task source connected.
 */
export type Opened = { readonly connected?: false } & (
  | { readonly plan: PulledPlan; readonly strip: Strip; readonly state: 'ready' | 'empty' }
  | {
      readonly plan: null;
      readonly strip: '';
      readonly state: 'error';
      readonly code: string | null;
      readonly kind?: string | null;
    }
);

/** What a refresh gives GanttApp, with how the pulls go; `notConnected` when nobody pulled, the plan being the kept one. */
export type Refreshed = GanttLoadResult & Pick<PulledPlan, 'sync'> & { readonly notConnected?: true };

/** What the pull gave: the new plan, or why there is none. */
interface Pulled {
  readonly plan: PulledPlan | null;
  readonly error: unknown;
}

/** A plan with a project made in Vikha is ready before its first task: GanttApp opens no project over the empty state. */
function stateOf({ items, projects }: PulledPlan): 'ready' | 'empty' {
  return items.length > 0 || projects.some(({ own }) => own === true) ? 'ready' : 'empty';
}

/** The request code and the kind a failure carries, when the server answered them; null when not. */
function failureIn(error: unknown): { readonly code: string | null; readonly kind: string | null } {
  return error instanceof ServerFailureError ? { code: error.code, kind: error.kind } : { code: null, kind: null };
}

/**
 * Open the chart: pull the tasks; on failure fall back to the last plan; with neither, the error state with the pull's
 * request code and kind.
 *
 * @remarks
 * Each failure goes to the reporter before the fallback, so the page shows what it can and nothing is lost. A
 * workspace with no task source connected is no failure: its last plan is shown with no strip, `connected` false, and
 * nothing is reported.
 */
export async function open(source: PlanSource, reporter: ErrorReporter): Promise<Opened> {
  const pulled = await source.refresh().then(
    (plan): Pulled => ({ plan, error: null }),
    (error: unknown): Pulled => ({ plan: null, error }),
  );
  if (pulled.plan !== null) return { plan: pulled.plan, strip: '', state: stateOf(pulled.plan) };
  const isConnected = !(pulled.error instanceof NotConnectedError);
  const unconnected = isConnected ? {} : { connected: false as const };
  if (isConnected) reporter.report(pulled.error, { action: 'refresh the plan' });
  const last = await orReported(() => source.last(), reporter, { action: 'read the last plan' });
  if (last === null) return { plan: null, strip: '', state: 'error', ...failureIn(pulled.error), ...unconnected };
  return { plan: last, strip: isConnected ? 'refreshFailed' : '', state: stateOf(last), ...unconnected };
}

/**
 * The chart over the plan read again: the strip and «no tracker» stay while nobody pulled since the page opened.
 */
export function openedAgain(before: Opened, plan: PulledPlan): Opened {
  const isPulled = before.plan !== null && before.plan.asOf !== plan.asOf;
  const unconnected = before.connected === false && !isPulled ? { connected: false as const } : {};
  return { plan, strip: isPulled ? '' : before.strip, state: stateOf(plan), ...unconnected };
}

/** The plan as GanttApp draws it, with how its pulls go. */
function drawnOf(plan: PulledPlan): Refreshed {
  return { data: prepare(plan), ...(plan.sync && { sync: plan.sync }) };
}

/**
 * Refresh (and retry): pull the tasks and hand GanttApp the new plan.
 *
 * @remarks
 * The plan carries its own times (`asOf`, `paymentsAsOf`) and the zone they are in (`sync`). Rejects when the pull fails, so GanttApp keeps the plan it
 * has. With no task source connected the plan is the one the server keeps now, which others may have changed since the
 * page drew it, and `notConnected` says so, which GanttApp says calmly; it rejects when that one cannot be read either.
 */
export async function refresh(source: PlanSource): Promise<Refreshed> {
  try {
    return drawnOf(await source.refresh());
  } catch (error: unknown) {
    if (!(error instanceof NotConnectedError)) throw error;
    return { ...drawnOf(await source.last()), notConnected: true };
  }
}
