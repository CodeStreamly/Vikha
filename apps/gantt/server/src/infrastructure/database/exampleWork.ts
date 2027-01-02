// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The example's statuses, types and priorities taken off a workspace's lists, with the example. */
import { withoutExample } from '../../domain/changingWork.ts';
import { withoutExampleRanks } from '../../domain/examplePriorities.ts';
import type { In } from './queries.ts';
import type { TaskRow } from './taskRows.ts';
import { drop, lost } from './work.ts';
import { workHeldInTurn } from './workHeld.ts';

/** What the workspace's tasks stand in and have, the type, the status and the priority, each three once; no task is read. */
function stoodIn({ db, scope }: In): Promise<Pick<TaskRow, 'task_type_id' | 'task_status_id' | 'priority'>[]> {
  const columns = ['task_type_id', 'task_status_id', 'priority'] as const;
  return db.selectFrom('tasks').select(columns).distinct().where('workspace_id', '=', scope).execute();
}

/** The ids of those of these rows the example added and nobody changed since, but for those at these places. */
function addedIn(
  rows: readonly { readonly key: string; readonly id: string; readonly isExample: boolean }[],
  used: ReadonlySet<string> = new Set(),
): string[] {
  return rows.filter(({ key, isExample }) => isExample && !used.has(key)).map(({ id }) => id);
}

/**
 * Take what the example added off the workspace's lists, in the transaction that deletes the example; what a task that
 * stays stands in stays with it.
 */
export async function dropExampleWork(at: In): Promise<void> {
  const { work, rows } = await workHeldInTurn(at);
  const listed = [...rows.statuses, ...rows.types];
  const ranks = addedIn(rows.priorities);
  if (addedIn(listed).length + ranks.length === 0) return;
  const stood = await stoodIn(at);
  const used = new Set(stood.flatMap((row) => [row.task_type_id, row.task_status_id]));
  const left = withoutExample(work, addedIn(listed, used));
  await drop(at, ['task_types', 'id'], lost(rows.types, left.types));
  await drop(at, ['task_statuses', 'id'], lost(rows.statuses, left.statuses));
  const tasks = stood.map(({ priority }) => ({ draft: { priority } }));
  const { priorities } = withoutExampleRanks({ work, tasks }, ranks);
  await drop(at, ['task_priorities', 'id'], lost(rows.priorities, priorities));
}
