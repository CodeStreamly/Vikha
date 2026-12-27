// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a refused save of a task says beside its sentence: the field and the kind, or the task as it is now.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { TaskChangedError, TaskMovedOnError, TaskRefusedError, TasksLeftError } from '../../src/domain/taskRefusals.ts';
import { refusedWith } from '../../src/interface/refusedWith.ts';
import { makeMilestone } from '../planning.ts';

test('AC6: a task refused names its field and its kind, with words for whoever has none for it', () => {
  const refused = new TaskRefusedError('kind', 'level');
  assert.deepEqual(refusedWith(refused), { field: 'kind', kind: 'level' });
  assert.match(refused.message, /cannot stand there/u);
});

test('AC6: a task over it in another project is said to be there, and a project kept elsewhere to be kept elsewhere', () => {
  const said = (['parent', 'project'] as const).map((field) => new TaskRefusedError(field, 'project').message);
  assert.match(said[0] ?? '', /task over it is in another project/u);
  assert.match(said[1] ?? '', /kept elsewhere/u);
});

test('#241 AC4: an entry with tasks and nowhere named for them says how many there are', () => {
  const refused = new TasksLeftError(3);
  assert.deepEqual(refusedWith(refused), { field: 'to', kind: 'tasks', tasks: 3 });
  assert.match(refused.message, /tasks \(3\)/u);
});

test('AC6: a change sent over another one comes back with the task as it is now', () => {
  const task = makeMilestone();
  const refused = new TaskChangedError(task);
  assert.deepEqual(refusedWith(refused), { kind: 'changed', task });
  assert.equal(refused.message, 'This task changed since you opened it. Look at it again, then make your change.');
  assert.equal(new TaskMovedOnError('ACME-1').message, 'The task ACME-1 changed since it was read');
});
