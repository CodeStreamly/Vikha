// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as a person may see it: the server sends only this.
 *
 * @remarks
 * As the design system's `GanttAccess.apply` narrows it: one limited to some projects gets only their items, payments
 * and procurements (and the procurements of no project), and no receivable the chart could not place; the hours of an
 * item not seen go with it. Without the money area no payment, procurement, rate or receivable leaves; without the
 * time off area no day away.
 */
import type { Access, GanttPlan } from '@vikha/domain';

/** The plan narrowed to the projects the access gives. */
function inProjects(plan: GanttPlan, projects: readonly string[]): GanttPlan {
  const isSeen = (project: string | null): boolean => project !== null && projects.includes(project);
  const items = plan.items.filter((item) => isSeen(item.project));
  const keys = new Set(items.map((item) => item.key));
  const narrowed: GanttPlan = {
    ...plan,
    projects: plan.projects.filter((project) => isSeen(project.id)),
    items,
    worklogs: plan.worklogs.filter((worklog) => keys.has(worklog.key)),
  };
  if (plan.payments !== undefined) narrowed.payments = plan.payments.filter((payment) => isSeen(payment.project));
  if (plan.costs !== undefined)
    narrowed.costs = plan.costs.filter((cost) => cost.project === null || isSeen(cost.project));
  if (plan.unplaced !== undefined) narrowed.unplaced = [];
  return narrowed;
}

/** The plan without its money. */
function withoutMoney(plan: GanttPlan): GanttPlan {
  const seen = { ...plan };
  delete seen.payments;
  delete seen.costs;
  delete seen.unplaced;
  delete seen.finance;
  delete seen.paymentsAsOf;
  return seen;
}

/** The plan as one with this access may see it. */
export function planSeen(plan: GanttPlan, access: Access): GanttPlan {
  const projects = access.projects === 'all' ? plan : inProjects(plan, access.projects);
  const money = access.areas.money === 'none' ? withoutMoney(projects) : projects;
  return access.areas.timeOff === 'none' ? { ...money, timeOff: [] } : money;
}

/** A procurement whose project its person may not see: refused, from the page and from an agent alike. */
export class OutOfReachError extends Error {
  /** The refusal, said the same way to the page and to an agent. */
  constructor() {
    super("This procurement's project is not one its person may see");
  }
}

/** Whether one seeing these projects reaches a record of this project: one of no project only seeing every project. */
export function isProjectReached(projects: Access['projects'], project: string | null): boolean {
  return projects === 'all' || (project !== null && projects.includes(project));
}
