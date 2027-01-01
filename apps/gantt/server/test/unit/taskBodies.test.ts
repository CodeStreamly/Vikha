// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page sends of a task kept in Vikha: what is read whole, and what is no such body at all.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ZodError } from 'zod';
import { commentAdd, taskAdd, taskChange } from '../../src/interface/taskBodies.ts';
import { makeAskedOnce, makeHarborDraft, makeWholeDraft } from '../ownTasks.ts';

/** The body that makes this task, or one with these fields too. */
const adding = (over: object = {}): string => JSON.stringify({ task: { ...makeWholeDraft(), ...over }, comment: null });

/** The body that changes a task from this to that. */
const changing = (was: object, task: object): string => JSON.stringify({ was, task, comment: 'Agreed' });

test('AC2: a task to make is read with everything the form holds', () => {
  assert.deepEqual(taskAdd(adding()), { task: makeWholeDraft(), comment: null });
});

test('AC1: a task to make says no more than its title, its project, its type and its status', () => {
  const { title, project, kind, state } = makeHarborDraft();
  const task = { title, project, kind, state };
  assert.deepEqual(taskAdd(JSON.stringify({ task, comment: 'New' })), { task, comment: 'New' });
});

test('AC3: a change is read with the fields that change, as they were and as they are to be', () => {
  const [was, task] = [{ due: null }, { due: '2026-12-11' }];
  assert.deepEqual(taskChange(changing(was, task)), { was, task, comment: 'Agreed' });
});

test('AC3: «was» and «task» may name their fields in any order, a day from the first one kept on among them', () => {
  const [was, task] = [
    { due: null, title: 'Cart' },
    { title: 'Pay', due: '1900-01-01' },
  ];
  assert.deepEqual(taskChange(changing(was, task)), { was, task, comment: 'Agreed' });
  assert.throws(() => taskChange(changing(was, { ...task, due: '1899-12-31' })), ZodError);
});

test('AC3: a change may say the days the work began and closed, or give them back; a task to make may not', () => {
  const [was, task] = [
    { began: null, closed: '2026-12-11' },
    { began: '2026-10-05', closed: null },
  ];
  assert.deepEqual(taskChange(changing(was, task)), { was, task, comment: 'Agreed' });
  assert.throws(() => taskChange(changing(was, { ...task, began: '5 Oct' })), ZodError);
  assert.throws(() => taskAdd(adding({ began: '2026-10-05' })), ZodError);
});

test('#492 AC1, AC2: a priority and labels may be taken away', () => {
  const none = { priority: null, labels: null };
  assert.deepEqual(taskAdd(adding(none)).task, makeWholeDraft(none));
});

test('AC4: a comment is read without the spaces around it, with the message it answers', () => {
  assert.deepEqual(commentAdd('{"text":" Paid ","to":"c-1"}'), { text: 'Paid', to: 'c-1' });
  assert.deepEqual(commentAdd('{"text":"Paid"}'), { text: 'Paid' });
});

test('AC1: a task to make may carry the id of its making, a UUID and nothing else', () => {
  const [task, id] = [makeWholeDraft(), makeAskedOnce().id];
  assert.deepEqual(taskAdd(JSON.stringify({ task, comment: null, id })), { task, comment: null, id });
  assert.throws(() => taskAdd(JSON.stringify({ task, comment: null, id: 'again' })), ZodError);
});

/** What is no body of these routes. */
const MALFORMED: readonly (readonly [string, () => unknown])[] = [
  ['a field a task does not have', () => taskAdd(adding({ epic: 'AC-1' }))],
  ['a day the calendar does not have', () => taskAdd(adding({ due: '2026-02-30' }))],
  ['a day the database does not keep', () => taskAdd(adding({ start: '0000-01-01' }))],
  ['more hours than a task takes', () => taskAdd(adding({ estimate: 100_000 }))],
  ['a title too long', () => taskAdd(adding({ title: 'x'.repeat(501) }))],
  ['a priority of no id', () => taskAdd(adding({ priority: '' }))],
  ['labels that are no list', () => taskAdd(adding({ labels: 'Launch' }))],
  ['a type of no id', () => taskAdd(adding({ kind: '' }))],
  ['a task for coding agents said outright', () => taskAdd(adding({ agents: true }))],
  ['a task with no title at all', () => taskAdd('{"task":{"project":"site","kind":"a","state":"b"},"comment":null}')],
  ['a change of nothing', () => taskChange(changing({}, {}))],
  ['a change that does not say what was read', () => taskChange(changing({}, { due: null }))],
  ['a change that reads one field and sends another', () => taskChange(changing({ due: null }, { start: null }))],
  ['a comment of spaces', () => commentAdd('{"text":"  "}')],
  ['a comment said to be somebody else’s', () => commentAdd('{"text":"Paid","by":"lee"}')],
];

for (const [name, sent] of MALFORMED) {
  test(`AC6: ${name} is no body of a task`, () => {
    assert.throws(sent, ZodError);
  });
}
