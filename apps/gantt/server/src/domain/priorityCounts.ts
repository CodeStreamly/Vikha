// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's priorities as an agent reads them: how many tasks have each, and what each project that chose its own
 * works with, the project's words for when to choose one in place of the workspace's.
 */
import { prioritiesThere, type GanttPlan, type WorkPriorities, type WorkPriority } from '@vikha/domain';

/** What a project that chose its own priorities works with. */
interface ProjectRanked extends WorkPriorities {
  readonly id: string;
  readonly name: string;
}

/** The workspace's priorities with how many tasks have each, and the projects that work with some of them only. */
export interface CountedPriorities {
  readonly priorities: readonly (WorkPriority & { readonly tasks: number })[];
  /** The id a new task gets. */
  readonly priority: string;
  readonly projects: readonly ProjectRanked[];
}

/** The priorities as the plan's tasks have them; a task read from a tracker has none of the workspace's. */
export function prioritiesCounted(
  work: WorkPriorities,
  { items, projects }: Pick<GanttPlan, 'items' | 'projects'>,
): CountedPriorities {
  const having = Map.groupBy(items, (item) => item.priority ?? null);
  return {
    priorities: work.priorities.map((one) => ({ ...one, tasks: having.get(one.id)?.length ?? 0 })),
    priority: work.priority,
    projects: projects.flatMap(({ id, name, priorities: choice }) =>
      choice === undefined ? [] : [{ id, name, ...prioritiesThere(work, choice) }],
    ),
  };
}
