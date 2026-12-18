// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The folders beside a workspace: the invented seed (`apps/gantt/seed/`) read and validated, its task copy put in
 * place of the workspace's, and the workspace's task copy removed.
 */
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import { folder } from '../serving.ts';
import { REPOSITORY } from '../support.ts';

/** The seed folder. */
const SEED = new URL('apps/gantt/seed/', REPOSITORY).pathname;

test("the seed's team and payments are read as the copy's own files are", async () => {
  const folders = new WorkspaceFolders(SEED, join(folder(), 'jira'));
  const [team, payments] = [await folders.seedTeam(), await folders.seedPayments()];
  assert.deepEqual(
    [team.timezone, (team.person ?? []).map((person) => person.account), (payments.payments ?? []).map((p) => p.id)],
    ['Europe/Lisbon', ['acct-nadia', 'acct-omar', 'acct-pat'], ['PAY-1', 'PAY-2', 'PAY-3']],
  );
});

test("the seed's tasks take the place of whatever the task copy held, as a pull leaves them", async () => {
  const tasks = join(folder(), 'jira');
  mkdirSync(join(tasks, 'items'), { recursive: true });
  writeFileSync(join(tasks, 'items', 'OLD-1.json'), '{}');
  await new WorkspaceFolders(SEED, tasks).seedTasks();
  const cache = new JiraCache(tasks);
  assert.deepEqual(
    [readdirSync(join(tasks, 'items')).includes('OLD-1.json'), cache.items().length, cache.state().asOf],
    [false, 10, '2026-12-10T10:00'],
  );
});

test('the task copy is removed whole, and removing one that is not there is no error', async () => {
  const tasks = join(folder(), 'jira');
  const folders = new WorkspaceFolders(SEED, tasks);
  await folders.seedTasks();
  await folders.dropTasks();
  await folders.dropTasks();
  assert.equal(existsSync(tasks), false);
});

test('a hidden folder a tool left in the seed, unreadable to the server, is not copied and stops nothing', async () => {
  const seed = folder();
  cpSync(SEED, seed, { recursive: true });
  const stray = join(seed, 'jira', 'items', '.claude', '.cc-writes');
  mkdirSync(stray, { recursive: true });
  chmodSync(stray, 0o000);
  const tasks = join(folder(), 'jira');
  await new WorkspaceFolders(seed, tasks).seedTasks();
  chmodSync(stray, 0o700);
  assert.deepEqual([existsSync(join(tasks, 'items', '.claude')), new JiraCache(tasks).items().length], [false, 10]);
});
