// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A status or a type removed over the tasks a person was shown, each with its own answer or the one for all: where they
 * stand after it, what their histories say, and what holds the removal back (#821).
 */
import assert from 'node:assert/strict';
import type { TasksShown, WorkRemoving, WorkType } from '@vikha/domain';
import { test } from 'vitest';
import { AnswersLackingError } from '../../src/domain/answeredTasks.ts';
import { workChanged, WorkRefusedError } from '../../src/domain/changingWork.ts';
import { EntryChangedError, ListChangedError } from '../../src/domain/conflict.ts';
import { USUAL_KEPT, type KeptWork } from '../../src/domain/keptWork.ts';
import { movedTasks } from '../../src/domain/movedTasks.ts';
import type { OwnTask, TasksWritten } from '../../src/domain/ownTasks.ts';
import { without } from '../../src/domain/recording.ts';
import { TasksLeftError } from '../../src/domain/taskRefusals.ts';
import { makeChangeMade, makeOwnTask } from '../ownTasks.ts';
import { makeStatusRemoved, makeTypeRemoved, makeWorkStatus, makeWorkType, statusCalled, typeCalled } from '../work.ts';

/** The usual lists with «Research», whose tasks go through these statuses. */
const withResearch = (...statuses: string[]): KeptWork => ({
  ...USUAL_KEPT,
  types: [...USUAL_KEPT.types, makeWorkType({ statuses })],
});

/** `review` removed, its tasks going to `progress` unless said otherwise, over the tasks shown. */
const reviewGone = (shown: TasksShown, to: string | null = 'progress'): WorkRemoving => ({
  ...makeStatusRemoved(statusCalled(USUAL_KEPT, 'review'), to),
  ...shown,
});

/** The type «bug» removed, its tasks becoming this, over the tasks shown. */
const bugGone = (to: string, shown: TasksShown): WorkRemoving => ({
  ...makeTypeRemoved(typeCalled(USUAL_KEPT, 'bug'), to),
  ...shown,
});

/** What the removal keeps of these tasks, made to these lists. */
function removed(
  tasks: readonly OwnTask[],
  asked: WorkRemoving,
  held: KeptWork = USUAL_KEPT,
): Omit<TasksWritten, 'about'> & { readonly types: readonly WorkType[]; readonly summary: string | null } {
  const { work, summary, ...answering } = without(workChanged(held, asked, 'unused'), ['about']);
  const lists = { before: held, after: { ...held, ...work }, ...{ to: null, ...answering } };
  return { ...movedTasks(tasks, lists, makeChangeMade()), types: work.types, summary };
}

/** Where each task stands after it. */
const stands = ({ tasks }: Pick<TasksWritten, 'tasks'>): unknown[] =>
  tasks.map(({ key, draft: { kind, state } }) => [key, kind, state]);

/** Three tasks: two in review, one just made. */
const REVIEWED = [
  makeOwnTask('ACME-1', { state: 'review' }),
  makeOwnTask('ACME-2', { state: 'review' }),
  makeOwnTask('ACME-3'),
];

test('#821 AC2 AC5: each task shown goes its own way or where all go, with a line that keeps the old name', () => {
  const shown = { each: { 'ACME-2': { to: 'done' } }, seen: ['ACME-1', 'ACME-2'] };
  const after = removed(REVIEWED, reviewGone(shown));
  assert.deepEqual(stands(after), [
    ['ACME-1', 'task', 'progress'],
    ['ACME-2', 'task', 'done'],
  ]);
  assert.deepEqual(
    after.lines.map(({ key, change: { field, from, to } }) => [key, field, from, to]),
    [
      ['ACME-1', 'status', 'In Review', 'In Progress'],
      ['ACME-2', 'status', 'In Review', 'Done'],
    ],
  );
  const summary = 'Removed the status «review»; its tasks go to «progress», but for 1 with an answer of their own';
  assert.equal(after.summary, summary);
});

test('#821 AC4: the status all get takes its place in the types that went through it, whoever was shown the tasks', () => {
  const held = withResearch('todo', 'review', 'done');
  const through = [reviewGone({ seen: [] }), reviewGone({}), reviewGone({}, null)].map(
    (asked) => removed([], asked, held).types.find(({ id }) => id === 'own-type')?.statuses,
  );
  assert.deepEqual(through, [
    ['todo', 'progress', 'done'],
    ['todo', 'progress', 'done'],
    ['todo', 'done'],
  ]);
});

/** The usual lists with «Shipped», which means done, and «Research», which goes through the first status and the last. */
function withShipped(): KeptWork {
  const shipped = makeWorkStatus({ id: 'shipped', name: 'Shipped', means: 'done' });
  return { ...withResearch('todo', 'done'), statuses: [...USUAL_KEPT.statuses, shipped] };
}

/** `done` removed over the task shown, or over none, its tasks going there. */
const doneGone = (to: string | null, shown: TasksShown = { seen: ['ACME-1'] }): WorkRemoving => ({
  ...makeStatusRemoved(statusCalled(USUAL_KEPT, 'done'), to),
  ...shown,
});

test.each<[string, TasksShown | undefined]>([
  ['over the tasks shown', undefined],
  ['with nobody shown them', {}],
])('#821 AC4: a type that could not finish without the status goes through the one in its place, %s', (_, shown) => {
  const after = removed([makeOwnTask('ACME-1', { state: 'done' })], doneGone('shipped', shown), withShipped());
  const research = after.types.find(({ id }) => id === 'own-type')?.statuses;
  assert.deepEqual([stands(after), research], [[['ACME-1', 'task', 'shipped']], ['todo', 'shipped']]);
});

test('#821 AC4: such a type holds the status back when what takes its place is no end, or nothing does', () => {
  const held = [makeOwnTask('ACME-1', { state: 'done' })];
  const refused = new WorkRefusedError('id', 'type', 'own-type');
  assert.throws(() => removed(held, doneGone('review'), withShipped()), refused);
  assert.throws(() => removed([], doneGone(null, {}), withShipped()), refused);
});

test('#821 AC6: a place that is no more is told as changed, not as a type that could not finish', () => {
  const held = [makeOwnTask('ACME-1', { state: 'done' })];
  assert.throws(() => removed(held, doneGone('gone'), withShipped()), ListChangedError);
});

test('#821 AC4: a type whose tasks do not go through the answer holds the removal back with all their keys', () => {
  const tasks = ['ACME-1', 'ACME-2', 'ACME-3'].map((key) => makeOwnTask(key, { kind: 'own-type', state: 'review' }));
  const each = { 'ACME-1': { to: 'blocked' }, 'ACME-3': { to: 'canceled' } };
  const asked = reviewGone({ each, seen: tasks.map(({ key }) => key) });
  const held = withResearch('todo', 'review', 'done');
  assert.throws(() => removed(tasks, asked, held), new AnswersLackingError(['ACME-1', 'ACME-3']));
});

test('#821 AC4: a task whose type does not go through the status for all goes there all the same when nobody was shown it', () => {
  const [held, task] = [withResearch('todo', 'done'), makeOwnTask('ACME-1', { kind: 'own-type', state: 'review' })];
  assert.deepEqual(stands(removed([task], reviewGone({}), held)), [['ACME-1', 'own-type', 'progress']]);
  assert.throws(() => removed([task], reviewGone({ seen: ['ACME-1'] }), held), new AnswersLackingError(['ACME-1']));
});

test('#821 AC4: a task given a type without its status stands in the one said for it, else in the nearest', () => {
  const tasks = ['ACME-1', 'ACME-2'].map((key) => makeOwnTask(key, { kind: 'bug', state: 'blocked' }));
  const shown = { each: { 'ACME-2': { to: 'own-type', state: 'done' } }, seen: ['ACME-1', 'ACME-2'] };
  const after = removed(tasks, bugGone('own-type', shown), withResearch('todo', 'progress', 'done'));
  assert.deepEqual(stands(after), [
    ['ACME-1', 'own-type', 'progress'],
    ['ACME-2', 'own-type', 'done'],
  ]);
});

test.each<[string, string, string]>([
  ['its new type has its own status', 'story', 'done'],
  ['its new type has not the one said', 'own-type', 'blocked'],
  ['the one said is no more', 'own-type', 'gone'],
])('#821 AC6: a status said for a task is refused as changed when %s', (_, to, state) => {
  const bug = makeOwnTask('ACME-1', { kind: 'bug', state: 'review' });
  const asked = bugGone('task', { each: { 'ACME-1': { to, state } }, seen: ['ACME-1'] });
  assert.throws(() => removed([bug], asked, withResearch('todo', 'progress', 'done')), ListChangedError);
});

/** What a refused removal says is another now: what the tasks were told to get, or the tasks themselves. */
const [LISTS, TASKS] = ['The statuses and types', 'The tasks that have it'];

test.each<[string, WorkRemoving, string]>([
  ['a status that is no more', reviewGone({ each: { 'ACME-1': { to: 'gone' } }, seen: ['ACME-1', 'ACME-2'] }), LISTS],
  ['the status that goes', reviewGone({ each: { 'ACME-1': { to: 'review' } }, seen: ['ACME-1', 'ACME-2'] }), LISTS],
  ['one task more', reviewGone({ seen: ['ACME-1', 'ACME-2', 'ACME-3'] }), TASKS],
  ['for all, a status that is no more', reviewGone({ seen: ['ACME-1', 'ACME-2'] }, 'gone'), LISTS],
])('#821 AC6: an answer of %s is refused, and says what changed', (_, asked, what) => {
  assert.throws(() => removed(REVIEWED, asked), new ListChangedError(what));
});

test('#821 AC6: a type of another level is no answer', () => {
  const bug = makeOwnTask('ACME-1', { kind: 'bug' });
  const asked = bugGone('task', { each: { 'ACME-1': { to: 'epic' } }, seen: ['ACME-1'] });
  assert.throws(() => removed([bug], asked), ListChangedError);
});

test('#821 AC6: the entry changed meanwhile is told before the tasks are asked about', () => {
  const was = { ...statusCalled(USUAL_KEPT, 'review'), name: 'Checking' };
  const asked = { ...makeStatusRemoved(was, 'gone'), seen: ['ACME-9'] };
  assert.throws(
    () => removed(REVIEWED, asked),
    (error: unknown) => {
      assert.ok(error instanceof EntryChangedError);
      assert.deepEqual(error.now, statusCalled(USUAL_KEPT, 'review'));
      return true;
    },
  );
});

test('#821 AC4: tasks with no answer hold the removal back with how many they are', () => {
  const each = { 'ACME-1': { to: 'done' } };
  assert.throws(() => removed(REVIEWED, reviewGone({ each, seen: ['ACME-1', 'ACME-2'] }, null)), new TasksLeftError(1));
});

test('#821: with nobody shown the tasks all of them go where it says, as before', () => {
  assert.deepEqual(stands(removed(REVIEWED, reviewGone({}))), [
    ['ACME-1', 'task', 'progress'],
    ['ACME-2', 'task', 'progress'],
  ]);
});
