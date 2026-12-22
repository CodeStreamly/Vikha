// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The plan GanttApp is handed at each draw: one object for as long as the page shows the same opened plan. */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import type { Opened } from '../application/loadPlan.ts';

/**
 * Hands each draw's props back with the plan of the first draw of the same opened plan.
 *
 * @remarks
 * GanttApp keeps what was refreshed or saved since the page opened itself, and drops it for a new `data` object: a
 * redraw for another reason (a newer version, a workspace added) must hand it the object it already has.
 */
export function keepingPlan(): (opened: Opened | 'loading', props: GanttAppProps) => GanttAppProps {
  let last: { readonly opened: Opened | 'loading'; readonly plan: GanttAppProps['data'] } | null = null;
  return (opened, props) => {
    const plan = last?.opened === opened ? last.plan : props.data;
    last = { opened, plan };
    return plan === undefined ? props : { ...props, data: plan };
  };
}
