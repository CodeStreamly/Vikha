// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as the page holds it: the server's plan plus `byKey`, the index of items GanttApp reads.
 *
 * @remarks
 * Domain layer: pure functions over the design system's types (its `index.d.ts`, the published contract). No
 * network, no DOM, no clock except where the caller passes «today».
 */
import type { GanttDataShape, GanttItem } from '../../../design-system/index.d.ts';

/**
 * The plan as the server sends it: everything GanttApp reads except the index of items by key.
 *
 * @remarks
 * Typed by the design system's contract, which GanttApp takes, and not by the shared domain's GanttPlan: the server's
 * item may have no project (null), which the design system's GanttItem does not allow yet.
 */
export type ServerPlan = Omit<GanttDataShape, 'byKey'>;

/** The server's plan, indexed by item key, as GanttApp takes it. */
export function prepare(plan: ServerPlan): GanttDataShape {
  const byKey: Record<string, GanttItem> = {};
  for (const item of plan.items) byKey[item.key] = item;
  return { ...plan, byKey };
}

/** A plan with nothing in it, for the loading and error states, so GanttApp never draws its sample data. */
export function emptyPlan(today: string): GanttDataShape {
  return {
    today,
    asOf: '',
    historyStart: today,
    jiraBase: '',
    people: [],
    timeOff: [],
    projects: [],
    items: [],
    byKey: {},
  };
}
