// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A character the database cannot keep is refused by its name before anything is done, on the page and to an agent. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeTaskAdding } from '../ownTasks.ts';
import { sent, tasking } from '../tasking.ts';
import { callerOf } from '../workingAgent.ts';

/** What whoever sent it is told. */
const REFUSED = 'The text holds a character that cannot be kept (U+0000 or half of an emoji): leave it out';

test('a body with it is answered 400', async () => {
  const dana = await tasking();
  const answer = await sent(dana, '', makeTaskAdding({ description: 'a\u0000b' }));
  assert.deepEqual(answer, [400, { error: REFUSED }]);
});

test('an agent that says it is told so by any tool, whatever the field', async () => {
  const call = callerOf(await tasking());
  const why = { by: 'dev-1', comment: 'agr\u0000eed' };
  assert.deepEqual(
    [
      await call('create_task', { title: 'Cart', project: 'harbor', ...why }),
      await call('add_type', { name: 'Research', level: 'task', statuses: null, ...why }),
    ],
    [
      [true, REFUSED],
      [true, REFUSED],
    ],
  );
});
