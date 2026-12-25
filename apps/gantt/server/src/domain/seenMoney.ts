// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan for one without the money area: no payment, procurement, rate or receivable, and no invoice task.
 *
 * @remarks
 * Whether a project is paid is not a sum: each says it in a word, or the page would call every project unpaid.
 *
 * @security one without the money area - an invoice task goes with its hours, its key on another task and its place in
 *   a project's team
 */
import { peopleHolding, type GanttPlan } from '@vikha/domain';
import { withTasks } from './seenTasks.ts';

/** The plan without its invoice tasks, each project's team those its other tasks are assigned to. */
function withoutInvoiceTasks(plan: GanttPlan): GanttPlan {
  const items = plan.items.filter((item) => item.invoice !== true);
  const isAssigned = (project: string, id: string): boolean =>
    items.some((item) => item.project === project && item.assignee === id);
  const projects = plan.projects.map((project) => ({
    ...project,
    team: project.team.filter((id) => isAssigned(project.id, id)),
  }));
  return { ...withTasks(plan, items), projects };
}

/** The plan's projects, each saying whether a payment is expected or received for it. */
function saidPaid({ projects, payments }: GanttPlan): GanttPlan['projects'] {
  const billed = new Set(payments?.map(({ project }) => project));
  return projects.map((project) => ({ ...project, paid: billed.has(project.id) }));
}

/** The plan without its money, the invoice tasks included. */
export function withoutMoney(plan: GanttPlan): GanttPlan {
  const seen = { ...plan, projects: saidPaid(plan) };
  delete seen.payments;
  delete seen.costs;
  delete seen.unplaced;
  delete seen.finance;
  delete seen.paymentsAsOf;
  return withoutInvoiceTasks(seen);
}

/** Whoever the plan's projects have in their teams, and whoever its invoice tasks, their hours and their histories name. */
export function namedOnInvoiceTasks(plan: GanttPlan): Set<string | null> {
  const invoiced = plan.items.filter((item) => item.invoice === true);
  const movers = invoiced.flatMap(({ history }) => history.map(({ by }) => by));
  return new Set([...peopleHolding({ ...withTasks(plan, invoiced), costs: [] }), ...movers]);
}
