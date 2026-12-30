// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The kind of data each rule of the problems is about: who may change it decides about them, who sees it reads them. */
import { PROBLEM_RULES, type ProblemRule, type RoleKind } from '@vikha/domain';
import type { Rights } from './rights.ts';
import { isEveryTaskWhole } from './seenItems.ts';

/**
 * The kind of each rule.
 *
 * @invariant every rule has a line of its own here: a rule with none does not compile.
 */
const KIND_OF_RULE: Readonly<Record<ProblemRule, 'plan' | 'payments' | 'costs'>> = {
  ...{ afterMilestone: 'plan', afterParent: 'plan', beforeBlocker: 'plan', parentMismatch: 'plan' },
  ...{ noMilestoneDate: 'plan', noAssignee: 'plan', noEstimate: 'plan', charterMissing: 'plan' },
  ...{ overdue: 'plan', blockedLong: 'plan', duplicate: 'plan', epicDoneOpen: 'plan', lowEvm: 'plan' },
  ...{ dayOff: 'plan', overNorm: 'plan', hoursElsewhere: 'plan' },
  ...{ payOverdue: 'payments', payUnconfirmed: 'payments', payPartly: 'payments' },
  ...{ invoiceDate: 'payments', noInvoiceTask: 'payments', noRate: 'costs' },
};

/** The kind whose editors decide about the problems of this rule; null for a rule this version does not know. */
export function kindOfRule(rule: string): Extract<RoleKind, 'plan' | 'payments' | 'costs'> | null {
  const known = PROBLEM_RULES.find((one) => one === rule);
  return known === undefined ? null : KIND_OF_RULE[known];
}

/** Whether nothing of a plan is closed to somebody: no task, no money, nobody's load or time off. */
export function isEverythingSeen(rights: Rights): boolean {
  const isMoneySeen = rights.may('payments', 'see', null) && rights.may('costs', 'see', null);
  const isOfPeopleSeen = rights.mayFor('load', 'see', null) && rights.mayFor('timeOff', 'see', null);
  return isMoneySeen && isOfPeopleSeen && isEveryTaskWhole(rights);
}

/**
 * Whether somebody is told of this rule's problems on the project; with none named, on any they see.
 *
 * @security the problems about money - each tells of a payment, so they are read with the payments alone
 */
export function isRuleSeen(rights: Rights, rule: string, project?: string | null): boolean {
  const kind = kindOfRule(rule);
  if (kind === null) return false;
  if (kind !== 'plan') return rights.may('payments', 'see', project);
  return rights.may('plan', 'see', project) || rights.mayOthers('tasks', 'see', project);
}
