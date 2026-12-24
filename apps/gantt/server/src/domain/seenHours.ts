// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The hours of a plan as one without the load area may see them: what each task took, never who logged it or when.
 *
 * @remarks
 * A task's hours stand on the first day logged on it, in one record of nobody, as a task's own line already tells; so
 * what was earned and spent by today counts as for everyone, while the curve of the weeks behind counts a task's
 * hours from its first day. The person's own hours stay as logged.
 *
 * @security one without the load area - who logged how much and on which day is told only of themselves
 */
import type { Access, ProblemRule, Worklog } from '@vikha/domain';

/** Nobody of the plan: whose hours those are is not told. */
const UNTOLD = '';

/** The two records as one of nobody, on the earlier day. */
function together(one: Worklog, other: Worklog): Worklog {
  const date = [one.date, other.date].toSorted().reduce((earlier) => earlier);
  return { person: UNTOLD, date, hours: one.hours + other.hours, key: one.key };
}

/** These hours with this person's own as logged, everybody else's as one record a task. */
export function hoursUntold(worklogs: readonly Worklog[], person: string | null): Worklog[] {
  const own = worklogs.filter((log) => log.person === person);
  const byTask = new Map<string, Worklog>();
  for (const log of worklogs) {
    if (log.person === person) continue;
    byTask.set(log.key, together(byTask.get(log.key) ?? { ...log, hours: 0 }, log));
  }
  return [...own, ...byTask.values()];
}

/** The rules of the problems that say how much a person works: a week over the norm, and whose hours are on another's task. */
const OF_LOAD: ReadonlySet<string> = new Set<ProblemRule>(['overNorm', 'hoursElsewhere']);

/** Whether one with this access is told of the problems of this rule: those about a person's load only with its area. */
export function isLoadRuleSeen({ areas }: Access, rule: string): boolean {
  return areas.load !== 'none' || !OF_LOAD.has(rule);
}
