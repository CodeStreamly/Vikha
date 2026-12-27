// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A plan with some of its tasks alone: only one another's keys on them and in their histories, and only their hours. */
import type { GanttPlan } from '@vikha/domain';
import { historyOfTasks } from './seenHistory.ts';

/** The plan's tasks as they name one another among these keys alone. */
function linkedAmong(items: GanttPlan['items'], keys: ReadonlySet<string>): GanttPlan['items'] {
  const named = new Set([...keys, ...items.flatMap(({ key, formerKeys }) => formerKeys ?? key)]);
  return items.map(({ blockedBy, ...item }) => {
    const blockers = blockedBy?.filter((key) => keys.has(key)) ?? [];
    return {
      ...item,
      parent: keyAmong(keys, item.parent),
      epic: keyAmong(keys, item.epic),
      blocks: item.blocks.filter((key) => keys.has(key)),
      history: historyOfTasks(item.history, named),
      ...(blockers.length === 0 ? {} : { blockedBy: blockers }),
    };
  });
}

/** The task's key when it is among these; null when it is not, or there is none. */
export function keyAmong(keys: ReadonlySet<string>, key: string | null): string | null {
  return key !== null && keys.has(key) ? key : null;
}

/** The plan with these of its tasks alone: the hours on them, and only one another's keys on them. */
export function withTasks(plan: GanttPlan, items: GanttPlan['items']): GanttPlan {
  const keys = new Set(items.map((item) => item.key));
  const worklogs = plan.worklogs.filter((worklog) => keys.has(worklog.key));
  return { ...plan, items: linkedAmong(items, keys), worklogs };
}
