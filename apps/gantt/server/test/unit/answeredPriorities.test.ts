// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A priority that goes, from the workspace or from a project's choice, over the tasks a person was shown: what each takes
 * and what holds the change back (#821).
 */
import assert from 'node:assert/strict';
import type { PriorityMove, PriorityRemoving } from '@vikha/domain';
import { test } from 'vitest';
import { AnswersLackingError, tasksMark } from '../../src/domain/answeredTasks.ts';
import { prioritiesChanged, type PrioritiesHeld } from '../../src/domain/changingPriorities.ts';
import { ListChangedError } from '../../src/domain/conflict.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import { PriorityStuckError } from '../../src/domain/priorityRefusals.ts';
import { makeOwnTask } from '../ownTasks.ts';
import { makeChoice, makePrioritiesHeld, makePriorityGiven, makePriorityRemoved, makeTasksOf } from '../priorities.ts';

/** Three tasks of «Harbor», the last two of «Critical». */
const TASKS = makeTasksOf('low', 'critical', 'critical');

/** The keys of those of «Critical». */
const KEYS = ['ACME-2', 'ACME-3'];

/** What each task takes when «Critical» goes. */
function takes(
  asked: Partial<PriorityRemoving> & { readonly mark?: string },
  held = makePrioritiesHeld(TASKS),
): unknown[] {
  return held.tasks.map(prioritiesChanged(held, { ...makePriorityRemoved(), ...asked }, 'new').gets);
}

/** «Harbor» given `high` and `low`, the tasks of `normal` and of «Critical» going where these moves say. */
function given(
  normal: Partial<PriorityMove>,
  critical: Partial<PriorityMove>,
  held: PrioritiesHeld,
  hidden = '',
): unknown[] {
  const moves = [
    { ...{ from: 'normal', to: 'low', n: 0 }, ...normal },
    { ...{ from: 'critical', to: 'high', n: 0 }, ...critical },
  ];
  const harbor = { id: 'harbor', name: 'Harbor', isSeen: ({ key }: { readonly key: string }) => key !== hidden };
  const { gets } = choiceGiven(held, makePriorityGiven({ priorities: makeChoice(), moves }), harbor);
  return held.tasks.map(gets);
}

test('#821 AC2 AC5: each task of a removed priority takes its own answer or the one for all, and the history says so', () => {
  const asked = makePriorityRemoved({ each: { 'ACME-3': { to: 'normal' } }, seen: KEYS });
  assert.deepEqual(takes(asked), [null, 'high', 'normal']);
  assert.equal(
    prioritiesChanged(makePrioritiesHeld(TASKS), asked, 'new').summary,
    'Removed the priority «Critical»; its tasks go to «high», but for 1 with an answer of their own',
  );
});

test('#821 AC4: a task of no project may take any of the workspace’s', () => {
  const held = makePrioritiesHeld([makeOwnTask('ACME-9', { project: null, priority: 'critical' })]);
  assert.deepEqual(takes({ to: 'low', seen: ['ACME-9'] }, held), ['low']);
});

test('#821: an agent’s mark of what it read stands for the keys', () => {
  const mark = tasksMark(TASKS.slice(1));
  assert.deepEqual(takes({ mark }), [null, 'high', 'high']);
  assert.throws(() => takes({ mark: tasksMark(TASKS) }), ListChangedError);
});

test('#821 AC2: with an answer for every task none is needed for all, and one left without holds the removal back', () => {
  const each = { 'ACME-2': { to: 'low' }, 'ACME-3': { to: 'normal' } };
  assert.deepEqual(takes({ to: null, each, seen: KEYS }), [null, 'low', 'normal']);
  assert.throws(() => takes({ to: null, each: { 'ACME-2': { to: 'low' } }, seen: KEYS }), new PriorityStuckError(1));
});

test.each<[string, Partial<PriorityRemoving>]>([
  ['one more task has it than was shown', { seen: ['ACME-2'], n: 2 }],
  ['a task shown has it no more', { seen: ['ACME-1', ...KEYS] }],
  ['an answer is no more', { each: { 'ACME-2': { to: 'gone' } }, seen: KEYS }],
  ['an answer is the one that goes', { each: { 'ACME-2': { to: 'critical' } }, seen: KEYS }],
  ['the answer for all is no more', { to: 'gone', seen: KEYS }],
])('#821 AC6: a removal is refused as changed when %s', (_, asked) => {
  assert.throws(() => takes(asked), ListChangedError);
});

test('#821 AC4: the tasks whose project does not work with their answer hold the removal back, all their keys named', () => {
  const choices = new Map([['harbor', makeChoice()]]);
  const held = makePrioritiesHeld([...TASKS, makeOwnTask('PIER-1', { project: 'pier', priority: 'critical' })], {
    choices,
  });
  const seen = [...KEYS, 'PIER-1'];
  assert.throws(() => takes({ to: 'normal', seen }, held), new AnswersLackingError(KEYS));
  assert.deepEqual(takes({ to: 'high', seen }, held), [null, 'high', 'high', 'high']);
});

test('#821 AC4: a project that chose the removed priority works with the one named for all in its place', () => {
  const choices = new Map([['harbor', makeChoice({ ids: ['critical', 'low'] })]]);
  assert.deepEqual(takes({ to: 'normal', seen: KEYS }, makePrioritiesHeld(TASKS, { choices })), [
    null,
    'normal',
    'normal',
  ]);
});

test('#821 AC2: each priority a project gives up has answers of its own', () => {
  const held = makePrioritiesHeld(makeTasksOf('normal', 'normal', 'critical'));
  const normal = { each: { 'ACME-2': { to: 'high' } }, seen: ['ACME-1', 'ACME-2'] };
  assert.deepEqual(given(normal, { seen: ['ACME-3'] }, held), ['low', 'high', 'high']);
  assert.deepEqual(given(normal, { n: 1 }, held), ['low', 'high', 'high']);
});

test('#821 AC6: what a project gives up is refused as changed over other tasks than were shown', () => {
  const held = makePrioritiesHeld(makeTasksOf('normal', 'critical'));
  const seen = ['ACME-1'];
  assert.throws(() => given({ seen: [] }, { n: 1 }, held), ListChangedError);
  assert.throws(() => given({ each: { 'ACME-1': { to: 'gone' } }, seen }, { n: 1 }, held), ListChangedError);
});

test('#821 AC4: the answers the project will not work with are named together, whichever priority they are for', () => {
  const held = makePrioritiesHeld(makeTasksOf('normal', 'critical', 'critical'));
  const [normal, critical] = [
    { each: { 'ACME-1': { to: 'critical' } }, seen: ['ACME-1'] },
    { each: { 'ACME-3': { to: 'normal' } }, seen: KEYS },
  ];
  assert.throws(() => given(normal, critical, held), new AnswersLackingError(['ACME-1', 'ACME-3']));
});

test('#821 AC7: a task the person does not see takes the answer for all, and no refusal tells of it', () => {
  const held = makePrioritiesHeld(makeTasksOf('normal', 'normal'));
  const normal = { each: { 'ACME-1': { to: 'high' } }, seen: ['ACME-1'] };
  assert.deepEqual(given(normal, {}, held, 'ACME-2'), ['high', 'low']);
  assert.throws(() => given({ seen: ['ACME-1', 'ACME-2'] }, {}, held, 'ACME-2'), ListChangedError);
});
