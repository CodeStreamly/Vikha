// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What changed among a plan's tasks from one reading of it to the next. */
import type { GanttItem } from '@vikha/domain';

/** How many tasks are new, differ in anything the plan holds of them, or are gone. */
export interface ItemChanges {
  readonly added: number;
  readonly changed: number;
  readonly removed: number;
}

/** Each task as the plan holds it, by its key. */
function heldByKey(items: readonly GanttItem[]): ReadonlyMap<string, string> {
  return new Map(items.map((item) => [item.key, JSON.stringify(item)]));
}

/** The changes from the tasks as read before to the tasks as read after, a task known by its key. */
export function itemChanges(before: readonly GanttItem[], after: readonly GanttItem[]): ItemChanges {
  const [was, now] = [heldByKey(before), heldByKey(after)];
  const both = [...now].filter(([key]) => was.has(key));
  return {
    added: now.size - both.length,
    changed: both.filter(([key, held]) => was.get(key) !== held).length,
    removed: was.size - both.length,
  };
}
