// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a save did with links, told from the plan its person is sent after it.
 *
 * @security whoever saved - a link and a task are told as that plan has them, and one it does not have is not told
 */
import type { GanttItem, GanttPlan, LinksSaved } from '@vikha/domain';
import type { TasksWritten } from './ownTasks.ts';

/** The links made and those gone, and the other tasks that got a line of them. */
export interface LinksTold extends LinksSaved {
  moved: GanttItem[];
}

/** The tasks kept in Vikha that got a line of a link by this save, as the plan has them; those sent whole alone. */
export function movedIn({ items }: Pick<GanttPlan, 'items'>, { lines }: Pick<TasksWritten, 'lines'>): GanttItem[] {
  const keys = new Set(lines.filter(({ change }) => change.field === 'link').map(({ key }) => key));
  const isMoved = ({ key, formerKeys }: GanttItem): boolean =>
    keys.has(key) || formerKeys?.some((one) => keys.has(one)) === true;
  return items.filter((item) => item.kind !== undefined && isMoved(item));
}

/** What the save of the task called so now did with links; `gone`, the ids it was asked to take away. */
export function linksTold(
  plan: Pick<GanttPlan, 'items' | 'links'>,
  written: Pick<TasksWritten, 'lines' | 'links'>,
  { now, gone }: { readonly now: string; readonly gone: readonly string[] },
): LinksTold {
  const { made = [], removed = [] } = written.links ?? {};
  const ids = new Set<string | null>(made.map(({ id }) => id));
  return {
    made: plan.links.filter(({ id }) => ids.has(id)),
    removed: [...new Set([...gone, ...removed.map(({ id }) => id)])],
    moved: movedIn(plan, written).filter(({ key }) => key !== now),
  };
}
