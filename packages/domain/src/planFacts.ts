// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A plan read once for the rules that look across its tasks: a task by its key, its children, its links and its hours. */
import type { ItemMark } from './decisions.ts';
import { listedBy } from './listedBy.ts';
import type { GanttItem, GanttPlan } from './plan.ts';
import { keysBefore, linksIn, type PlanLinks } from './planLinks.ts';

/** The plan with its tasks by key and by what ties them. */
export interface PlanFacts {
  readonly plan: GanttPlan;
  /** The task of this key; undefined for none, or one the plan does not hold. */
  readonly item: (key: string | null) => GanttItem | undefined;
  /** The tasks right under this one. */
  readonly children: (key: string) => readonly GanttItem[];
  /** What the plan's tasks are linked by. */
  readonly links: PlanLinks;
  /** The tasks this one begins after the end of, each once, in the plan's order. */
  readonly blockers: (key: string) => readonly GanttItem[];
  /** The hours each person logged on this task, in the order they first did. */
  readonly logged: (key: string) => ReadonlyMap<string, number>;
  /** Whether a person said this of the task; the team's own task has the sub-tasks right under it be the team's too. */
  readonly isMarked: (item: GanttItem, mark: ItemMark) => boolean;
}

/** Finds one of these tasks by its key: undefined for none, or one that is not among them. */
export function itemByKey(items: readonly GanttItem[]): PlanFacts['item'] {
  const byKey = new Map<string | null, GanttItem>(items.map((item) => [item.key, item]));
  return (key) => byKey.get(key);
}

/** The hours each person logged, task by task. */
function hoursLogged({ worklogs }: GanttPlan): PlanFacts['logged'] {
  const byKey = new Map<string, Map<string, number>>();
  for (const { key, person, hours } of worklogs) {
    const people = byKey.get(key) ?? new Map<string, number>();
    byKey.set(key, people.set(person, (people.get(person) ?? 0) + hours));
  }
  return (key) => byKey.get(key) ?? new Map<string, number>();
}

/** What people said of the tasks. */
function marksOf({ marks = {} }: GanttPlan): PlanFacts['isMarked'] {
  const isSaid = (key: string, mark: ItemMark): boolean => marks[key]?.[mark] === true;
  return ({ key, parent }, mark) => isSaid(key, mark) || (mark === 'shared' && parent !== null && isSaid(parent, mark));
}

/** The plan's facts. */
export function factsOf(plan: GanttPlan): PlanFacts {
  const [item, links] = [itemByKey(plan.items), linksIn(plan)];
  return {
    ...{ plan, item, links },
    children: listedBy(plan.items, ({ parent }) => [parent]),
    blockers: (key) => keysBefore(links, key).flatMap((before) => item(before) ?? []),
    logged: hoursLogged(plan),
    isMarked: marksOf(plan),
  };
}
