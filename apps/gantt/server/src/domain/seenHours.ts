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
import type { Worklog } from '@vikha/domain';

/** Nobody of the plan: whose hours those are is not told. */
const UNTOLD = '';

/** The two records as one of nobody, on the earlier day. */
function together(one: Worklog, other: Worklog): Worklog {
  const date = one.date < other.date ? one.date : other.date;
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
