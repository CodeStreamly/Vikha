// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The rows of the statuses and types every workspace starts with; from then on they are its own (`work.ts`). */
import { USUAL_WORK } from '@vikha/domain';
import type { In } from './queries.ts';

/** Give a workspace just made the statuses and types every one starts with, in the transaction that makes it. */
export async function startWork({ db, scope }: In): Promise<void> {
  const listed = (id: string, position: number): { workspace_id: typeof scope; word: string; position: number } => ({
    ...{ workspace_id: scope, word: id, position },
  });
  const statuses = USUAL_WORK.statuses.map(({ id, means }, position) => ({ ...listed(id, position), means }));
  const types = USUAL_WORK.types.map(({ id, level }, position) => ({
    ...listed(id, position),
    ...{ level, takes_every_status: true },
  }));
  await db.insertInto('task_statuses').values(statuses).execute();
  await db.insertInto('task_types').values(types).execute();
}
