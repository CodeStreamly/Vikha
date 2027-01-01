// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose tasks an agent counts as it changes the statuses for one who sees every project but not everything of them: a
 * task of no project has a status too, and its person is told that there are more, never how many.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeMilestone } from '../planning.ts';
import { makeRoomyWork } from '../work.ts';
import { makeLumenTasks, makeWorkingAgent, WHY } from '../workingAgent.ts';

/** Dana, who may change the settings and sees every project, and of the money nothing. */
const MONEYLESS = {
  role: 'manager',
  access: { projects: 'all', areas: { settings: 'edit', money: 'none' } },
} as const;

/** The tasks of the workspace's projects, and one of none, which stands where two of them do. */
const ITEMS = [...makeLumenTasks(), makeMilestone({ key: 'LW-5', type: 'task', status: 'To Do', project: null })];

/** The lists after a change, by how many tasks have each status. */
const COUNTED = z.object({ statuses: z.array(z.object({ id: z.string(), tasks: z.number() })) });

test('a status that has a task they do not see too is told with those they see and that there are more', async () => {
  const { call } = await makeWorkingAgent({ dana: MONEYLESS, lists: makeRoomyWork(), items: ITEMS });
  const [isError, words] = await call('remove_status', { status: 'Pitches', ...WHY });
  assert.deepEqual(
    [isError, String(words).split(':')[0]],
    [true, 'The status «Pitches» has tasks (2 you see, and more)'],
  );
});

test('after a change the entries are counted with the tasks they see alone', async () => {
  const { call } = await makeWorkingAgent({ dana: MONEYLESS, lists: makeRoomyWork(), items: ITEMS });
  const [isError, answer] = await call('change_status', { status: 'Pitches', name: 'Drafts', ...WHY });
  const { statuses } = COUNTED.parse(answer);
  assert.deepEqual([isError, statuses.find(({ id }) => id === 'pitches')], [false, { id: 'pitches', tasks: 2 }]);
});
