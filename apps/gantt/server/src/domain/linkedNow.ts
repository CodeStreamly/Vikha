// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every task a link may name and every link there is, at the moment of a save: those kept in Vikha as they are held then,
 * a tracker's as the plan at hand has them.
 */
import {
  drawnMeaning,
  drawnType,
  type GanttItem,
  type GanttPlan,
  type LinkedItem,
  type ReadLink,
  type WorkLists,
} from '@vikha/domain';
import { standingOf, type OwnTask, type TasksHeld } from './ownTasks.ts';

/** What of a task a link is judged by: where it stands, whose it is, and its `kind` when Vikha keeps it. */
export type LinkedTask = LinkedItem & Pick<GanttItem, 'project' | 'assignee' | 'kind'>;

/** The whole plan, whoever looks at it, as far as links read it. */
export type PlanAtHand = Pick<GanttPlan, 'items' | 'links'>;

/** The tasks and the links of the whole plan now. */
export interface LinkedNow {
  readonly items: readonly LinkedTask[];
  readonly links: readonly ReadLink[];
}

/** A task kept in Vikha as a link weighs it. */
function keptTask(work: WorkLists, { key, formerKeys, draft }: OwnTask): LinkedTask {
  const { project, assignee, kind, parent } = draft;
  const { type, status } = standingOf(work, draft);
  const { status: drawn, cat } = drawnMeaning(status.means);
  return {
    ...{ key, formerKeys: [...formerKeys], type: drawnType(type.id, type.level), parent, epic: null },
    ...{ project, assignee, kind, status: drawn, cat },
  };
}

/** The whole plan as its links are judged over these tasks held. */
export function linkedNow(
  { tasks, links, work }: Pick<TasksHeld, 'tasks' | 'links' | 'work'>,
  plan: PlanAtHand,
): LinkedNow {
  return {
    items: [...tasks.map((task) => keptTask(work, task)), ...plan.items.filter(({ kind }) => kind === undefined)],
    links: [...links, ...plan.links.filter(({ tracker }) => tracker === true)],
  };
}

/** The task called by this key now, else the one that had it; undefined where no plan holds one. */
export function taskNow({ items }: Pick<LinkedNow, 'items'>, key: string | null): LinkedTask | undefined {
  return (
    items.find((item) => item.key === key) ?? items.find(({ formerKeys }) => formerKeys?.some((had) => had === key))
  );
}
