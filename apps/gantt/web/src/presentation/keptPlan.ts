// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The plan GanttApp is handed at each draw: one object for as long as the page shows the same opened plan. */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import type { Opened, Refreshed } from '../application/loadPlan.ts';

/** One that hears of each plan the person is shown, as a change is made over what was shown. */
export interface PlanHearer {
  /** Hear what plan is drawn anew. */
  show(opened: Opened | 'loading'): void;
  /** Hear the plan GanttApp refreshes to on its way there; absent for one that needs only what is drawn. */
  refreshed?(pulling: Promise<Refreshed>): Promise<Refreshed>;
}

/** Who hears of each plan the person is shown: the tasks' statuses and types, and the tasks kept in Vikha. */
export interface HearingPlans {
  readonly hearing: readonly PlanHearer[];
}

/** The refresh whose plan each of these hears on its way to GanttApp. */
export function heardBy(
  hearing: readonly Pick<PlanHearer, 'refreshed'>[],
  onRefresh: () => Promise<Refreshed>,
): () => Promise<Refreshed> {
  return () => hearing.reduce((pulling, one) => one.refreshed?.(pulling) ?? pulling, onRefresh());
}

/**
 * Hands each draw's props back with the plan of the first draw of the same opened plan.
 *
 * @remarks
 * GanttApp keeps what was refreshed or saved since the page opened itself, and drops it for a new `data` object: a
 * redraw for another reason (a newer version, a workspace added) must hand it the object it already has, and is no new
 * plan to whoever hears of plans either.
 */
export function keepingPlan(
  hearing: readonly Pick<PlanHearer, 'show'>[],
): (opened: Opened | 'loading', props: GanttAppProps) => GanttAppProps {
  let last: { readonly opened: Opened | 'loading'; readonly plan: GanttAppProps['data'] } | null = null;
  return (opened, props) => {
    if (last?.opened !== opened) for (const one of hearing) one.show(opened);
    const plan = last?.opened === opened ? last.plan : props.data;
    last = { opened, plan };
    return plan === undefined ? props : { ...props, data: plan };
  };
}
