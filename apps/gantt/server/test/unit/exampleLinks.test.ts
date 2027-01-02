// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links of the tasks an example leaves with go with them, and the histories of the tasks that stay say where the
 * gone ones stood last: by that alone a line is cut for its reader from then on.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/exampleTasks.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { deleteExample } from '../../src/infrastructure/database/exampleRows.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { makeEmail } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** What is done to the tasks' own tables, and to the lines that tell of a link. */
const OF_TASKS = /^(?:DELETE FROM (?:tasks|task_links|kept_links|projects)|UPDATE task_log SET stood)\b/u;

test('where a task of the example stood last is written in the lines of its links before it goes', async () => {
  const lists = { statuses: [], types: [], priorities: [], choices: [] };
  const { db, asked } = scriptedDatabase((text) => (text.includes('AS statuses') ? [lists] : []));
  const gone = { payments: [], members: [], recorded: { by: makeEmail(), reason: '^Set up$' } };
  await deleteExample({ db, scope: scopeFor('acme') }, gone);
  assert.deepEqual(
    asked.flatMap(({ text }) => OF_TASKS.exec(text) ?? []),
    ['UPDATE task_log SET stood', 'DELETE FROM task_links', 'DELETE FROM tasks', 'DELETE FROM projects'],
  );
});
