// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A task said in words: each name the id or the key it means, and the type and status chosen when none is said (#28). */
import assert from 'node:assert/strict';
import type { GanttPlan, TaskDraft, WorkLists } from '@vikha/domain';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { TaskRefusedError } from '../../src/domain/taskRefusals.ts';
import { fieldsMeant, itemCalled, newTaskMeant } from '../../src/domain/taskSaid.ts';
import { makeHarborDraft, makeHeldTasks, makeWholeDraft } from '../ownTasks.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { makeChoice, makeKept } from '../priorities.ts';
import { makeLumenWork, makeWorkStatus, makeWorkType } from '../work.ts';

/** The plan as it is seen: a task that had another key, one called by that key now, ACME's, and three projects, two own. */
function makeSeen(over: Partial<GanttPlan> = {}): GanttPlan {
  const project = { priority: 1, team: [] };
  return makeEmptyPlan({
    items: [
      makeMilestone({ key: 'NEW-1', formerKeys: ['OLD-1', 'OLD-2'] }),
      makeMilestone({ key: 'OLD-2' }),
      ...['ACME-1', 'ACME-2', 'ACME-3'].map((key) => makeMilestone({ key })),
    ],
    projects: [
      { ...project, id: 'harbor', name: 'Harbor Works', own: true },
      { ...project, id: 'site', name: 'Site' },
      { ...project, id: 'pier', name: 'Pier', own: true },
    ],
    ...over,
  });
}

/** What these words mean over the usual lists, where «Pier» chose two priorities, and the plan seen; of a task of a project. */
const meantBy = (said: Partial<TaskDraft>, seen = makeSeen(), project: string | null = null): Partial<TaskDraft> =>
  fieldsMeant({ work: makeKept({ choices: new Map([['pier', makeChoice()]]) }), project }, seen, said);

/** The type and the status a new task is given over these lists, with these fields said. */
function chosen(said: Partial<TaskDraft> = {}, lists: Partial<WorkLists> = {}): [string, string] {
  const { tasks, work } = makeHeldTasks();
  const held = makeHeldTasks(tasks, { ...work, ...lists });
  const { kind, state } = newTaskMeant(held, makeSeen(), { title: 'Cart', project: 'harbor', ...said });
  return [kind, state];
}

test('AC2: a task is called by its key now before one it had, whatever the case, and by nothing else', () => {
  const { items } = makeSeen();
  assert.deepEqual(
    ['new-1', 'Old-1', 'old-2', 'NEW-9'].map((said) => itemCalled(items, said)?.key),
    ['NEW-1', 'NEW-1', 'OLD-2', undefined],
  );
});

test('AC3: a project, a type, a status and the tasks named are the ids and the keys of what they name', () => {
  assert.deepEqual(
    meantBy({
      ...{ project: 'harbor works', kind: 'Sub-task', state: 'IN PROGRESS' },
      ...{ parent: 'old-1', blocks: ['acme-2', 'zz-9'] },
    }),
    { project: 'harbor', kind: 'subtask', state: 'progress', parent: 'NEW-1', blocks: ['ACME-2', 'zz-9'] },
  );
});

test('AC3: a parent nobody sees is left as it was said, and what is emptied stays emptied', () => {
  assert.deepEqual(
    [meantBy({ parent: 'zz-9' }), meantBy({ parent: null, project: null }), meantBy({ due: null })],
    [{ parent: 'zz-9' }, { parent: null, project: null }, { due: null }],
  );
});

test('AC2: every other field of the form is taken as it was said', () => {
  const whole = makeWholeDraft();
  assert.deepEqual(meantBy(whole), whole);
});

test('AC6: a project nobody sees is refused with those seen that keep their tasks in Vikha, or with none', () => {
  const none = makeSeen({ projects: [] });
  const words = 'No project, or more than one, is called «Quay». Those that keep their tasks in Vikha: ';
  assert.throws(() => meantBy({ project: 'Quay' }), new RefusedError(`${words}«Harbor Works» (harbor), «Pier» (pier)`));
  assert.throws(() => meantBy({ project: 'Quay' }, none), new RefusedError(`${words}none`));
});

test('AC6: a type and a status that are not are refused with what there is, each by what it is', () => {
  assert.throws(() => meantBy({ kind: 'Saga' }), /^RefusedError: No type is called «Saga»\. There are: .*\(epic\)/u);
  assert.throws(() => meantBy({ state: 'Ready' }), /^RefusedError: No status is called «Ready»\. .*\(todo\)/u);
});

test('#808 AC6: a priority is said by its id or its name, of those the task’s project works with', () => {
  assert.deepEqual(
    [
      meantBy({ priority: 'CRITICAL' }),
      meantBy({ priority: 'High' }, makeSeen(), 'pier'),
      meantBy({ project: 'Harbor Works', priority: 'normal' }, makeSeen(), 'pier'),
      meantBy({ priority: null }),
    ],
    [{ priority: 'critical' }, { priority: 'high' }, { project: 'harbor', priority: 'normal' }, { priority: null }],
  );
});

test('#808 AC6: one the project does not work with is refused with those it does', () => {
  const words = 'No priority of this project is called «Critical». There are: «High» (high), «Low» (low)';
  const said = { title: 'Cart', project: 'pier', priority: 'Critical' };
  assert.throws(() => meantBy({ priority: 'Critical' }, makeSeen(), 'pier'), new RefusedError(words));
  const held = makeHeldTasks([], makeKept({ choices: new Map([['pier', makeChoice()]]) }));
  assert.throws(() => newTaskMeant(held, makeSeen(), said), new RefusedError(words));
});

test('AC1: a new task says what was said, its type and its status the ids of their names', () => {
  const said = makeHarborDraft({ project: 'Pier', kind: 'Bug', state: 'Done', parent: 'acme-2' });
  assert.deepEqual(newTaskMeant(makeHeldTasks(), makeSeen(), said), {
    ...makeHarborDraft({ project: 'pier', kind: 'bug', state: 'done', parent: 'ACME-2' }),
  });
});

test('AC1: a task of no project is left for the save to refuse', () => {
  assert.equal(newTaskMeant(makeHeldTasks(), makeSeen(), makeHarborDraft({ project: null })).project, null);
});

test('AC1: a type left out is a task, alone, under a milestone or under one not held, and a sub-task under a task', () => {
  assert.deepEqual(
    [chosen(), chosen({ parent: null }), chosen({ parent: 'ACME-1' }), chosen({ parent: 'ZZ-9' })],
    [
      ['task', 'todo'],
      ['task', 'todo'],
      ['task', 'todo'],
      ['task', 'todo'],
    ],
  );
  assert.deepEqual(
    [chosen({ parent: 'acme-2' }), chosen({ parent: 'ACME-3' })],
    [
      ['subtask', 'todo'],
      ['subtask', 'todo'],
    ],
  );
});

test('AC6: a type left out is chosen alike under a task nobody sees and under one there is none of', () => {
  const { tasks, work } = makeHeldTasks();
  const seen = makeSeen({ items: [], projects: [] });
  const kindUnder = (parent: string): string =>
    newTaskMeant(makeHeldTasks(tasks, work), seen, { title: 'Cart', project: null, parent }).kind;
  assert.deepEqual([kindUnder('ACME-2'), kindUnder('ACME-3'), kindUnder('ZZ-9')], ['task', 'task', 'task']);
});

test('AC6: so it is under a task not sent to who sees its project', () => {
  const seen = makeSeen({ items: [makeMilestone({ key: 'ACME-1' })] });
  const kindUnder = (parent: string): string =>
    newTaskMeant(makeHeldTasks(), seen, { title: 'Cart', project: 'harbor', parent }).kind;
  assert.deepEqual([kindUnder('ACME-1'), kindUnder('ACME-2'), kindUnder('ZZ-9')], ['task', 'task', 'task']);
});

test('AC1: the usual type is taken though another of its level stands before it', () => {
  const { types } = makeHeldTasks().work;
  const lists = { types: [makeWorkType({ id: 'cut', level: 'sub' }), makeWorkType({ id: 'shoot' }), ...types] };
  assert.deepEqual([chosen({}, lists)[0], chosen({ parent: 'ACME-2' }, lists)[0]], ['task', 'subtask']);
});

test('AC1: where the usual type was removed, the first of its level is taken', () => {
  const types = [
    makeWorkType({ id: 'over', level: 'over' }),
    makeWorkType({ id: 'cut', level: 'sub' }),
    makeWorkType({ id: 'shoot' }),
    makeWorkType({ id: 'edit' }),
  ];
  assert.deepEqual(chosen({}, { types })[0], 'shoot');
  const { tasks } = makeHeldTasks();
  const held = makeHeldTasks(
    tasks.map((task) => ({ ...task, draft: { ...task.draft, kind: 'shoot' } })),
    {
      ...{ types, statuses: makeHeldTasks().work.statuses },
    },
  );
  assert.equal(newTaskMeant(held, makeSeen(), { title: 'Cut', project: null, parent: 'ACME-2' }).kind, 'cut');
});

test('AC1: a status left out is the first to be started its type goes through, else the first not planned yet', () => {
  const statuses = [
    makeWorkStatus({ id: 'doing', means: 'progress' }),
    makeWorkStatus({ id: 'ideas', means: 'backlog' }),
    makeWorkStatus({ id: 'ready', means: 'todo' }),
    makeWorkStatus({ id: 'queued', means: 'todo' }),
  ];
  const other = makeWorkType({ id: 'other', statuses: ['doing'] });
  const through = (ids: string[] | null) => ({ statuses, types: [other, makeWorkType({ id: 'task', statuses: ids })] });
  assert.deepEqual(
    [through(null), through(['queued', 'ideas']), through(['doing', 'ideas'])].map((lists) => chosen({}, lists)[1]),
    ['ready', 'queued', 'ideas'],
  );
  assert.deepEqual(chosen({ kind: 'Shoot' }, makeLumenWork()), ['shoot', 'ideas']);
});

test('AC6: with no type of its level, or no status, to choose, the field is refused and nothing is guessed', () => {
  assert.throws(() => chosen({}, { types: [] }), new TaskRefusedError('kind', 'gone'));
  assert.throws(() => chosen({}, { statuses: [] }), new TaskRefusedError('state', 'gone'));
});
