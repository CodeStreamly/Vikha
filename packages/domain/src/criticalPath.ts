// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A milestone's critical path: the chain of tasks, each begun after the end of the one before, that ends with its task
 * finishing last.
 *
 * @remarks
 * The design system's `GanttRules.criticalPath`. Each step back takes the one finishing last, the plan's first of those
 * finishing on one day. A sub-task, a canceled task and one missing a day take no part, nor does a task of another
 * milestone. A chain that comes round to itself ends there.
 */
import { dayNumber } from './days.ts';
import type { GanttItem } from './plan.ts';
import { keysBefore, linksIn, type LinkedItem, type LinkedPlan } from './planLinks.ts';

/** What of a task the path reads. */
type PathItem = LinkedItem & Pick<GanttItem, 'start' | 'due'>;

/** What of a plan the path reads, so the page passes the design system's wider plan as it is. */
interface PathPlan extends LinkedPlan {
  readonly items: readonly PathItem[];
}

/** A task that may stand on the path. */
interface Step {
  readonly key: string;
  /** The day number it finishes on. */
  readonly due: number;
}

/** The milestone's tasks that may stand on its path. */
function stepsOf(items: readonly PathItem[], milestone: string): Step[] {
  return items.flatMap(({ key, type, epic, start, due, status }) => {
    const isOut = epic !== milestone || type === 'subtask' || status === 'Canceled';
    return isOut || start === null || due === null ? [] : [{ key, due: dayNumber(due) }];
  });
}

/** The step that finishes last, the first of those that finish on one day; undefined of none. */
function lastOf(steps: readonly Step[]): Step | undefined {
  const [last] = [...steps].sort((one, other) => other.due - one.due);
  return last;
}

/** The keys on the critical path of the milestone of this key; none when it has no task with both its days. */
export function criticalPathOf(plan: PathPlan, milestone: string): Set<string> {
  const steps = stepsOf(plan.items, milestone);
  const links = linksIn(plan);
  const path = new Set<string>();
  let step = lastOf(steps);
  while (step !== undefined && !path.has(step.key)) {
    path.add(step.key);
    const before = keysBefore(links, step.key);
    step = lastOf(steps.filter(({ key }) => before.includes(key)));
  }
  return path;
}
