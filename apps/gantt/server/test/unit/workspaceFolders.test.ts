// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The folder beside a workspace: its task copy, removed whole when the workspace goes. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import { folder } from '../serving.ts';

test('the task copy is removed whole, and removing one that is not there is no error', async () => {
  const tasks = join(folder(), 'jira');
  mkdirSync(join(tasks, 'items'), { recursive: true });
  writeFileSync(join(tasks, 'items', 'AC-1.json'), '{}');
  const folders = new WorkspaceFolders(tasks);
  await folders.dropTasks();
  await folders.dropTasks();
  assert.equal(existsSync(tasks), false);
});
