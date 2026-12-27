// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * By which right a task kept in Vikha is made, changed and commented on: a milestone by the right to change the plan,
 * any other task by the right to change the tasks, and one that becomes the other by both (#803).
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type TaskDraft } from '@vikha/domain';
import { test } from 'vitest';
import type { TasksHeld } from '../../src/domain/ownTasks.ts';
import { changedTask, madeTask } from '../../src/domain/savingTasks.ts';
import { NotTheirsError } from '../../src/domain/taskRights.ts';
import {
  makeHeldTasks,
  makeOwnTask,
  makeTaskAdding,
  makeTaskChanging,
  makeTaskSaver,
  PLAN_ALONE,
  TASKS_ALONE,
} from '../ownTasks.ts';

const { manager: BOTH } = ROLE_TEMPLATES;

/** What came of an act: kept, or refused for want of the right. */
function outcomeOf(act: () => unknown): 'kept' | 'refused' {
  try {
    act();
    return 'kept';
  } catch (error: unknown) {
    assert.ok(error instanceof NotTheirsError);
    return 'refused';
  }
}

test.each<[string, Access, string[]]>([
  ['the plan alone', PLAN_ALONE, ['kept', 'refused', 'refused']],
  ['the tasks alone', TASKS_ALONE, ['refused', 'kept', 'kept']],
  ['both', BOTH, ['kept', 'kept', 'kept']],
])('one who may change %s makes a milestone, a task or a sub-task by that right', (_name, access, all) => {
  const making = (over: Partial<TaskDraft>) => (): unknown =>
    madeTask(makeHeldTasks(), { ...makeTaskAdding(over), key: 'ACME-9' }, makeTaskSaver([], access));
  const asked = [{ kind: 'epic' }, { kind: 'task' }, { kind: 'subtask', parent: 'ACME-2' }];
  assert.deepEqual(
    asked.map((over) => outcomeOf(making(over))),
    all,
  );
});

/** A milestone and a task, neither with anything under it, changed by one of these rights. */
function changing(access: Access, key: string, was: Partial<TaskDraft>, task: Partial<TaskDraft>): string {
  const held = makeHeldTasks([makeOwnTask('ACME-1', { kind: 'epic' }), makeOwnTask('ACME-2')]);
  return outcomeOf(() => changedTask(held, { ...makeTaskChanging(was, task), key }, makeTaskSaver([], access)));
}

test.each<[string, Access, string[]]>([
  ['the plan alone', PLAN_ALONE, ['kept', 'refused', 'refused', 'refused']],
  ['the tasks alone', TASKS_ALONE, ['refused', 'kept', 'refused', 'refused']],
  ['both', BOTH, ['kept', 'kept', 'kept', 'kept']],
])('one who may change %s changes a milestone, a task, and one into the other by that right', (_name, access, all) => {
  const [title, renamed] = [{ title: 'Checkout' }, { title: 'Pay' }];
  assert.deepEqual(
    [
      changing(access, 'ACME-1', title, renamed),
      changing(access, 'ACME-2', title, renamed),
      changing(access, 'ACME-1', { kind: 'epic' }, { kind: 'task' }),
      changing(access, 'ACME-2', { kind: 'task' }, { kind: 'epic' }),
    ],
    all,
  );
});

test.each<[string, Access, string[]]>([
  ['the plan alone', PLAN_ALONE, ['refused', 'kept', 'kept']],
  ['the tasks alone', TASKS_ALONE, ['refused', 'refused', 'refused']],
  ['both', BOTH, ['kept', 'kept', 'kept']],
])('one who may change %s sends a milestone to another project with its tasks by both rights', (_name, access, all) => {
  const [from, to] = [{ project: 'harbor' }, { project: 'pier' }];
  const [renamed, alone] = [{ title: 'Pay' }, makeHeldTasks([makeOwnTask('ACME-1', { kind: 'epic' })])];
  const sent = (held: TasksHeld, was: Partial<TaskDraft>, task: Partial<TaskDraft>): string =>
    outcomeOf(() => changedTask(held, { ...makeTaskChanging(was, task), key: 'ACME-1' }, makeTaskSaver([], access)));
  assert.deepEqual(
    [sent(makeHeldTasks(), from, to), sent(alone, from, to), sent(makeHeldTasks(), { title: 'Launch' }, renamed)],
    all,
  );
});

test('a refusal says by which right it would be let through', () => {
  const adding = (kind: string) => ({ ...makeTaskAdding({ kind }), key: 'ACME-9' });
  assert.throws(() => madeTask(makeHeldTasks(), adding('epic'), makeTaskSaver([], TASKS_ALONE)), {
    name: 'NotTheirsError',
    message: 'You may not change the milestones of this workspace',
  });
  assert.throws(() => madeTask(makeHeldTasks(), adding('task'), makeTaskSaver([], PLAN_ALONE)), {
    name: 'NotTheirsError',
    message: 'You may not change the tasks of this workspace',
  });
});
