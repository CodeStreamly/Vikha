// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's lists and a project's priorities to one a part of the workspace is closed to: what is counted of the
 * tasks they see by name alone, and of those they see while the payments are closed.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeTaskAdding } from '../ownTasks.ts';
import { makeChoice, makePriorityGiven } from '../priorities.ts';
import { gives, ranked, rankedTasks, rankingAgent } from '../ranking.ts';
import { opened, saved, tasking } from '../tasking.ts';

test('#821 AC1: a milestone kept in Vikha and told by its name alone is counted to nobody, a tracker neither', async () => {
  const { dana, call } = await rankingAgent();
  const { key } = await saved(dana, '', makeTaskAdding({ kind: 'epic', parent: null }));
  const asked = { list: 'types', entry: 'epic', project: 'Harbor' };
  const [, whole] = await call('read_tasks_having', asked);
  await dana.setDana({ role: 'manager', access: { areas: { settings: 'edit', chart: 'none', tasks: 'none' } } });
  const [, named] = await call('read_tasks_having', asked);
  const told = await opened(dana, key);
  assert.partialDeepStrictEqual(whole, { tasks: 1, tracked: 0 });
  assert.partialDeepStrictEqual(named, { tasks: 0, tracked: 0 });
  assert.deepEqual([told?.key, told?.['state']], [key, undefined]);
});

test('#808 AC7: one the payments are closed to is counted every task of the project they give its priorities', async () => {
  const dana = await tasking({ role: 'manager', access: { areas: { money: 'none' } } });
  await rankedTasks(dana, 'normal');
  const moves = [{ from: 'normal', to: 'low', n: 1 }];
  const [status] = await gives(dana, 'harbor', makePriorityGiven({ priorities: makeChoice(), moves }));
  assert.deepEqual([status, (await ranked(dana))['tasks']], [200, { 'HARB-1': 'low' }]);
});
