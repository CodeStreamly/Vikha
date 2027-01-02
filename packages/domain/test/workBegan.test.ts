// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Whether work on a task has begun: by where it stands today, else by what was done of it before. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { drawnMeaning } from '../src/taskRules.ts';
import { WORK_MEANINGS } from '../src/work.ts';
import { isUnbegunNow, workBegan } from '../src/workBegan.ts';

test('work has not begun in the backlog, among the tasks to do and while blocked, and has in every other status', () => {
  const standing = WORK_MEANINGS.map((means) => [means, isUnbegunNow(drawnMeaning(means))]);
  assert.deepEqual(standing, [
    ['backlog', true],
    ['todo', true],
    ['progress', false],
    ['review', false],
    ['waiting', false],
    ['blocked', true],
    ['done', false],
    ['canceled', false],
  ]);
});

test('a task blocked or moved back has begun once the day its work began is known, and not before', () => {
  const standing = ['To Do', 'Blocked', 'In Progress'].map((status) => [
    workBegan({ status }),
    workBegan({ status, began: null }),
    workBegan({ status, began: '2026-12-01' }),
  ]);
  assert.deepEqual(standing, [
    [false, false, true],
    [false, false, true],
    [true, true, true],
  ]);
});
