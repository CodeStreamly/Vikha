// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as the page holds it: the server's plan plus `byKey`, the index of items GanttApp reads.
 *
 * @remarks
 * Domain layer: pure functions over the design system's types (its `index.d.ts`, the published contract). No
 * network, no DOM, no clock except where the caller passes «today».
 */
import type { GanttDataShape, GanttItem, GanttWarning, OffTable } from '../../../design-system/index.d.ts';
import { withOffered, type ServerFinance } from './offeredRates.ts';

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
 * The plan as the server sends it: everything GanttApp reads except the index of items by key, and its problems; how its
 * pulls go is the application's (`PulledPlan`).
 *
 * @remarks
 * Typed by the design system's contract, which GanttApp takes, and not by the shared domain's GanttPlan: the server's
 * item may have no project (null), which the design system's GanttItem does not allow yet.
 */
export type ServerPlan = Omit<GanttDataShape, 'byKey' | 'sync' | 'finance'> &
  Partial<PlanProblems> & { readonly finance?: ServerFinance };

/** One yes, the owner's among those who may give it, and nobody who is only told. */
const ONE_YES: NonNullable<OffTable['leave']> = [{ who: 'owner', part: 'final' }];

/**
 * Who answers for time off of each kind, as Vikha keeps it: one yes of whoever may decide on that person's.
 *
 * @remarks
 * A kind not said here GanttApp takes by a table of its own, with a team lead who agrees first and sick days that wait
 * for nobody, and so promises what the server does not do. Its words have no «whoever may decide»: the owner, who always
 * may, is named for all of them.
 */
const OFF_ANSWERS: OffTable = { leave: ONE_YES, unpaid: ONE_YES, sick: ONE_YES, other: ONE_YES };

/**
 * The server's plan, indexed by item key and with the rates offered among those a sum counts at, as GanttApp takes it;
 * its problems stay on it for GanttApp's checks.
 */
export function prepare(plan: ServerPlan): GanttDataShape & Partial<PlanProblems> {
  const byKey: Record<string, GanttItem> = {};
  for (const item of plan.items) byKey[item.key] = item;
  const { finance, ...rest } = plan;
  return { ...rest, byKey, offChain: OFF_ANSWERS, ...(finance && { finance: withOffered(finance) }) };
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
