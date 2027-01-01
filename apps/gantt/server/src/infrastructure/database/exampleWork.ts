// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The example's statuses, types and priorities taken off a workspace's lists, with the example. */
import { withoutExample } from '../../domain/changingWork.ts';
import { withoutExampleRanks } from '../../domain/examplePriorities.ts';
import type { In } from './queries.ts';
import { tasksHeld } from './tasksHeld.ts';
import { drop, lost } from './work.ts';
import { workHeldInTurn } from './workHeld.ts';

/** The ids of those of these rows the example added and nobody changed since. */
function addedIn(rows: readonly { readonly id: string; readonly isExample: boolean }[]): string[] {
  return rows.filter(({ isExample }) => isExample).map(({ id }) => id);
}

/**
 * Take what the example added off the workspace's lists, in the transaction that deletes the example; what a task that
 * stays stands in stays with it.
 */
export async function dropExampleWork(at: In): Promise<void> {
  const held = await workHeldInTurn(at);
  const { work, rows } = held;
  const [example, ranks] = [addedIn([...rows.statuses, ...rows.types]), addedIn(rows.priorities)];
  if (example.length + ranks.length === 0) return;
  const { tasks } = await tasksHeld(at, held);
  const used = new Set(tasks.flatMap(({ draft: { kind, state } }) => [kind, state]));
  const left = withoutExample(
    work,
    example.filter((id) => !used.has(id)),
  );
  await drop(at, ['task_types', 'id'], lost(rows.types, left.types));
  await drop(at, ['task_statuses', 'id'], lost(rows.statuses, left.statuses));
  const { priorities } = withoutExampleRanks({ work, tasks }, ranks);
  await drop(at, ['task_priorities', 'id'], lost(rows.priorities, priorities));
}
