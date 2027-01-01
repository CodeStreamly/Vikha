// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A problem of the plan: one broken rule, as data, in the design system's shape (`GanttWarning`), so the page draws the
 * very list an agent reads.
 */
import type { GanttItem, IsoDate } from './plan.ts';

/**
 * The rules a plan may break, each by the design system's id; what breaks each is said at its function.
 *
 * @remarks
 * They are the design system's checks (`GanttRules.warnings`, `GanttPay.warnings`) that the plan holds the facts for.
 * Its others read what no plan of ours carries yet: risks, agents' deliveries, acceptance, budgets, pay.
 */
export const PROBLEM_RULES = [
  'afterMilestone',
  'afterParent',
  'beforeBlocker',
  'noMilestoneDate',
  'noAssignee',
  'overdue',
  'parentMismatch',
  'noEstimate',
  'dayOff',
  'blockedLong',
  'duplicate',
  'epicDoneOpen',
  'hoursElsewhere',
  'lowEvm',
  'overNorm',
  'payOverdue',
  'payUnconfirmed',
  'payPartly',
  'invoiceDate',
  'noInvoiceTask',
  'noRate',
  'charterMissing',
] as const;

/** The id of a rule a plan may break. */
export type ProblemRule = (typeof PROBLEM_RULES)[number];

/** What a problem tells: days, names, several of them, keys and figures, by the words of its sentence. */
type ProblemArgs = Record<string, string | number | readonly string[] | null>;

/** One broken rule: what it is about (a task, a payment, a person's week or a project) and what it tells. */
export interface Problem {
  id: string;
  rule: ProblemRule;
  /** The sentence it is said with: the rule's own, or one of its cases. */
  msg: string;
  args: ProblemArgs;
  /** The task it is about; of a payment, its invoice task. */
  key?: string;
  project?: string | null;
  payment?: string;
  /** The person over capacity, in the week from this Monday's day number. */
  person?: string;
  monday?: number;
  /** The project that runs without a charter. */
  charter?: string;
}

/** A task's problem by this rule, told with these args; `msg` names the case of a rule that has several. */
export function itemProblem(
  { key, project }: GanttItem,
  rule: ProblemRule,
  { args = {}, msg }: { readonly args?: ProblemArgs; readonly msg?: string },
): Problem {
  const id = msg === undefined ? `${rule}:${key}` : `${rule}:${key}:${msg}`;
  return { id, rule, msg: msg ?? rule, key, project, args };
}

/** Whether both days are known and the first is after the second. */
export function isLater(day: IsoDate | null, other: IsoDate | null): boolean {
  return day !== null && other !== null && day > other;
}
