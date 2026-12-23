// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who a plan's records are of: the people its projects, tasks, hours and money name. */
import type { GanttPlan } from './plan.ts';

/** The ids named: the projects' teams, assignees, owners, and whoever logged hours or changed anything, a project's name included. */
export function peopleNamed(plan: GanttPlan): Set<string | null> {
  const records = [...(plan.payments ?? []), ...(plan.costs ?? []), ...plan.projects];
  return new Set([
    ...plan.projects.flatMap(({ team }) => team),
    ...plan.items.flatMap(({ assignee, history }) => [assignee, ...history.map(({ by }) => by)]),
    ...plan.worklogs.map(({ person }) => person),
    ...(plan.costs ?? []).map(({ owner }) => owner),
    ...records.flatMap(({ log = [] }) => log.map(({ by }) => by)),
  ]);
}
