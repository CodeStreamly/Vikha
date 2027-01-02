// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every field a task's history can name, those no form has any more among them, is read from the database and from the
 * exported file: a line is kept for good, so one unread would close the whole workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ITEM } from '../../src/interface/exportTasks.ts';
import { makeMilestone } from '../planning.ts';
import { HISTORY_FIELDS, makeEmptyLine, makeEmptyRow } from '../historyFields.ts';
import { AT_ACME, scriptedTasks } from '../scriptedTasks.ts';

test.each(HISTORY_FIELDS)('a line of %s is read from the database with every task of the workspace', async (field) => {
  const { store } = scriptedTasks({ lines: [makeEmptyRow(field)] });
  const { tasks } = await store.all();
  assert.deepEqual(
    tasks.map(({ history }) => history.map((line) => line.field)),
    [[field], []],
  );
  assert.equal(await store.change(() => ({ about: 'HARB-2', tasks: [], lines: [] }), AT_ACME), 'HARB-2');
});

test.each(HISTORY_FIELDS)('a line of %s is in the exported file as it was kept', (field) => {
  const line = makeEmptyLine(field);
  assert.deepEqual(ITEM.parse({ ...makeMilestone(), history: [line] }).history, [line]);
});
