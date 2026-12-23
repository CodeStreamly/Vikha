// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as the page holds it: the server's plan plus `byKey`, the index of items GanttApp reads.
 *
 * @remarks
 * Domain layer: pure functions over the design system's types (its `index.d.ts`, the published contract). No
 * network, no DOM, no clock except where the caller passes «today».
 */
import type { PlanSync } from '@vikha/domain';
import type { GanttDataShape, GanttItem, GanttWarning } from '../../../design-system/index.d.ts';

/**
 * The plan's problems as the server found them, for this person, by the same rules an agent is told them by.
 *
 * @remarks
 * Their rules are the shared domain's `ProblemRule`; the design system's `RuleId` does not name each of them yet,
 * though its Problems list draws them all.
 */
export interface PlanProblems {
  readonly problems: readonly GanttWarning[];
}

/**
 * The plan as the server sends it: everything GanttApp reads except the index of items by key, and its problems.
 *
 * @remarks
 * Typed by the design system's contract, which GanttApp takes, and not by the shared domain's GanttPlan: the server's
 * item may have no project (null), which the design system's GanttItem does not allow yet.
 */
export type ServerPlan = Omit<GanttDataShape, 'byKey'> & Partial<PlanProblems>;

/** The plan, and how the pulls of its tasks go: no `sync` where nothing can go stale (no tracker connected, the demo). */
export type PulledPlan = ServerPlan & { readonly sync?: PlanSync };

/** The server's plan, indexed by item key, as GanttApp takes it; its problems stay on it for GanttApp's checks. */
export function prepare(plan: ServerPlan): GanttDataShape & Partial<PlanProblems> {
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
