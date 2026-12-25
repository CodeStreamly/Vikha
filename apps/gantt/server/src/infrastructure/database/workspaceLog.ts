// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The history of a workspace in the database: a line for each change to its settings or its agent key. */
import type { HistoryLine } from '../../application/agentKeyPorts.ts';
import type { In } from './queries.ts';

/** Keep the line in the workspace's history, in the transaction of the change it tells of. */
export async function keepLine({ db, scope }: In, { by, comment, summary }: HistoryLine): Promise<void> {
  await db
    .insertInto('workspace_log')
    .values({ workspace_id: scope, by_person: by, action: 'workspace.edit', summary, comment })
    .execute();
}
