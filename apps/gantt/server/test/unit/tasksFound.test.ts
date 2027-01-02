// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Tasks found by what they are: each filter by every name its value has, what is not known told, the order of those
 * found and their pages.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type GanttItem, type GanttPlan, type TaskLink, type WorkLists } from '@vikha/domain';
import { test } from 'vitest';
import type { TaskAsk } from '../../src/domain/taskAsk.ts';
import { tasksFound, type TasksFound } from '../../src/domain/tasksFound.ts';
import { keysFound, makeFindable, makeSearched } from '../finding.ts';
import { makeKeptLink } from '../links.ts';
import { makeMilestone } from '../planning.ts';

/** The usual lists with «To Do» renamed «Open», a status «Ready» that means the same, and a type «Research» of tasks. */
const LISTS: WorkLists = {
  statuses: [
    ...USUAL_WORK.statuses.map((status) => (status.id === 'todo' ? { ...status, name: 'Open' } : status)),
    { id: 's-ready', name: 'Ready', means: 'todo' },
  ],
  types: [...USUAL_WORK.types, { id: 't-research', name: 'Caf\u00e9 research', level: 'task', statuses: null }],
};

/** The milestones «Launch» and «Opening» with tasks of each kind under them, a tracker's among them. */
function makeMixed(): GanttPlan {
  const projects = ['site', 'pier'].map((id) => ({ id, name: `Acme ${id}`, priority: 1, team: [] }));
  const tracked: Partial<GanttItem> = { type: 'bug', status: 'In Review', cat: 'progress', labels: ['Launch'] };
  return makeSearched(
    [
      makeMilestone({ key: 'HARB-1', kind: 'epic', state: 'progress', formerKeys: ['OLD-1'] }),
      makeMilestone({ key: 'PIER-1', title: 'Opening', project: 'pier', state: 'progress', kind: 'epic' }),
      makeFindable('HARB-2', { epic: 'HARB-1', assignee: 'dev-1', labels: ['Client  feedback'] }),
      makeFindable('HARB-3', { epic: 'HARB-1', kind: 't-research', state: 's-ready', assignee: 'pm-1' }),
      makeFindable('PIER-2', { epic: 'PIER-1', project: 'pier', type: 'bug', kind: 'bug' }),
      makeMilestone({ key: 'AC-9', epic: 'PIER-1', project: 'pier', assignee: 'dev-1', ...tracked }),
    ],
    { projects, work: LISTS },
  );
}

/** What this ask finds among those: the keys, in the plan's order, and what it named that is not known. */
function found(ask: TaskAsk, plan = makeMixed()): readonly [string[], readonly string[]] {
  const { tasks, unknown } = tasksFound(plan, ask, { skip: 0, limit: 50 });
  const keys = new Set(tasks.map(({ item }) => item.key));
  return [plan.items.map(({ key }) => key).filter((key) => keys.has(key)), unknown];
}

test.each<[string, TaskAsk, string[]]>([
  ['a status by its name', { statuses: [' open '] }, ['HARB-2', 'PIER-2']],
  ['a status by its id', { statuses: ['s-ready'] }, ['HARB-3']],
  ['a status by the chart’s word where none is called so', { statuses: ['to do'] }, ['HARB-2', 'HARB-3', 'PIER-2']],
  ['a status of a tracker’s task too', { statuses: ['In Review'] }, ['AC-9']],
  ['any of several statuses', { statuses: ['ready', 'in review'] }, ['HARB-3', 'AC-9']],
  ['a type by its name', { types: ['CAF\u00c9 research'] }, ['HARB-3']],
  ['a type by its id, a tracker’s task too', { types: ['bug'] }, ['PIER-2', 'AC-9']],
  ['a label however it is written', { labels: ['client feedback'] }, ['HARB-2']],
  ['a label of a tracker’s task', { labels: ['launch'] }, ['AC-9']],
  ['a milestone by its key', { epics: ['harb-1'] }, ['HARB-2', 'HARB-3']],
  ['a milestone by a key it had', { epics: ['OLD-1'] }, ['HARB-2', 'HARB-3']],
  ['a milestone by its title', { epics: [' opening'] }, ['PIER-2', 'AC-9']],
  ['a person by the id', { people: ['dev-1'] }, ['HARB-2', 'AC-9']],
  ['a person by the name', { people: ['omar LIND'] }, ['HARB-3']],
  ['a project by its name', { projects: ['acme pier'] }, ['PIER-1', 'PIER-2', 'AC-9']],
  ['all that is asked together', { projects: ['pier'], people: ['dev-1'], types: ['bug'], words: 'launch' }, ['AC-9']],
  ['nothing in particular', {}, ['HARB-1', 'PIER-1', 'HARB-2', 'HARB-3', 'PIER-2', 'AC-9']],
])('AC2: tasks are found by %s', (_by, ask, keys) => {
  assert.deepEqual(found(ask), [keys, []]);
});

test.each<[string, TaskAsk, string[], string]>([
  ['status', { statuses: ['Ready', 'Parked'] }, ['HARB-3'], 'No status «Parked» among those that may be seen'],
  ['type', { types: ['Chore', 'bug'] }, ['PIER-2', 'AC-9'], 'No type «Chore» among those that may be seen'],
  ['label', { labels: ['Launch', 'Later'] }, ['AC-9'], 'No label «Later» among those that may be seen'],
  [
    'milestone',
    { epics: ['HARB-2', 'OLD-1'] },
    ['HARB-2', 'HARB-3'],
    'No milestone «HARB-2» among those that may be seen',
  ],
  ['person', { people: ['pm-1', 'Nadia'] }, ['HARB-3'], 'No person «Nadia» among those that may be seen'],
  [
    'project',
    { projects: ['Dock', 'pier'] },
    ['PIER-1', 'PIER-2', 'AC-9'],
    'No project «Dock» among those that may be seen',
  ],
])('AC2: a %s that is not there is told, and those of the one that is there are found', (_what, ask, keys, why) => {
  assert.deepEqual(found(ask), [keys, [why]]);
});

test('AC2: a filter of which nothing is known finds nothing, whatever else is asked', () => {
  const unknown = ['No project «Dock» among those that may be seen', 'No status «Parked» among those that may be seen'];
  assert.deepEqual(found({ statuses: ['Parked'], projects: ['Dock'], words: 'checkout' }), [[], unknown]);
});

test('AC2: a milestone and a person are asked by a name that several have: the tasks of each are found', () => {
  const people = ['dev-1', 'dev-9'].map((id) => ({ id, name: 'Dana', short: 'D', norm: 40 }));
  const plan = makeSearched(
    [
      ...['HARB-1', 'PIER-1'].map((key) => makeMilestone({ key })),
      makeFindable('HARB-2', { epic: 'HARB-1', assignee: 'dev-1' }),
      makeFindable('HARB-3', { epic: 'PIER-1', assignee: 'dev-9' }),
    ],
    { people },
  );
  const both = ['HARB-2', 'HARB-3'];
  assert.deepEqual([keysFound(plan, { epics: ['launch'] }), keysFound(plan, { people: ['dana'] })], [both, both]);
});

test('AC2: milestones and people whose names differ in a sign or a space alone are told apart', () => {
  const [first, other] = [
    { id: 'dev-1', name: 'Ann Alee', short: 'AA', norm: 40 },
    { id: 'dev-9', name: 'Anna Lee', short: 'AL', norm: 40 },
  ];
  const items = [
    makeMilestone({ key: 'HARB-1', title: 'Release 1.10' }),
    makeMilestone({ key: 'PIER-1', title: 'Release 11.0' }),
    makeFindable('HARB-2', { epic: 'HARB-1', assignee: 'dev-1' }),
    makeFindable('HARB-3', { epic: 'PIER-1', assignee: 'dev-9' }),
  ];
  const plan = makeSearched(items, { people: [first, other] });
  assert.deepEqual(
    [{ epics: ['release  1.10 '] }, { people: ['ANN alee'] }, { epics: ['Release 110'] }].map((ask) =>
      found(ask, plan),
    ),
    [
      [['HARB-2'], []],
      [['HARB-2'], []],
      [[], ['No milestone «Release 110» among those that may be seen']],
    ],
  );
});

test.each<[string, TaskAsk]>([
  ['a status kept with a letter of two signs', { statuses: ['caf\u00e9'] }],
  ['a type', { types: ['CAFE\u0301 research'] }],
  ['a label', { labels: ['cafe\u0301'] }],
  ['a milestone', { epics: ['cafe\u0301'] }],
  ['a person', { people: ['Zoe\u0308'] }],
  ['a project', { projects: ['cafe\u0301'] }],
])('AC2: %s is found by its name, a letter of it typed as one sign or as two', (_what, ask) => {
  const [project, status] = [
    { id: 'pier', name: 'Caf\u00e9', priority: 1, team: [] },
    { id: 's-cafe', name: 'Cafe\u0301', means: 'todo' as const },
  ];
  const work = { ...LISTS, statuses: [...LISTS.statuses, status] };
  const its = { epic: 'PIER-1', project: 'pier', assignee: 'dev-9', labels: ['Caf\u00e9'] };
  const plan = makeSearched(
    [
      makeMilestone({ key: 'PIER-1', title: 'Caf\u00e9' }),
      makeFindable('HARB-1'),
      makeFindable('PIER-2', { ...its, kind: 't-research', state: 's-cafe' }),
    ],
    { projects: [project], people: [{ id: 'dev-9', name: 'Zo\u00eb', short: 'Z', norm: 40 }], work },
  );
  assert.deepEqual(found(ask, plan), [['PIER-2'], []]);
});

test('AC2: a person whose id is asked is that one, whoever is called so', () => {
  const people = [
    { id: 'omar', name: 'Dana', short: 'D', norm: 40 },
    { id: 'dev-9', name: 'Omar', short: 'O', norm: 40 },
  ];
  const items = [makeFindable('HARB-1', { assignee: 'omar' }), makeFindable('HARB-2', { assignee: 'dev-9' })];
  assert.deepEqual(keysFound(makeSearched(items, { people }), { people: ['omar'] }), ['HARB-1']);
});

test('AC2: a plan that names no statuses and types is asked by the usual ones', () => {
  const plan = makeSearched([makeFindable('HARB-1'), makeMilestone({ key: 'HARB-2' })]);
  delete plan.work;
  assert.deepEqual(keysFound(plan, { statuses: ['In Progress'], types: ['Milestone epic'] }), ['HARB-2']);
});

/** A task held by others: by one not finished, by one done, by one canceled, and by one the plan does not hold. */
function makeHeldUp(): GanttItem[] {
  const ended = (key: string, status: 'Done' | 'Canceled'): GanttItem =>
    makeFindable(key, { status, cat: 'done', state: status === 'Done' ? 'done' : 'canceled' });
  return [
    makeFindable('HARB-1'),
    ended('HARB-2', 'Done'),
    { ...ended('HARB-3', 'Canceled'), cat: 'progress', blockedBy: ['HARB-1'] },
    makeFindable('HARB-4', { blockedBy: ['HARB-1', 'HARB-2', 'HARB-3', 'ZZ-1'] }),
    makeFindable('HARB-5', { blockedBy: ['HARB-2', 'HARB-3'] }),
    makeFindable('HARB-6', { status: 'Blocked', cat: 'progress', state: 'blocked' }),
    makeFindable('HARB-7', { status: 'In Progress', cat: 'progress', column: 'waiting' }),
    makeFindable('HARB-8', { status: 'In Progress', cat: 'progress', column: null }),
  ];
}

test('AC2: a task waits on those not finished that block it, a finished one on none', () => {
  const { tasks } = tasksFound(makeSearched(makeHeldUp()), {}, { skip: 0, limit: 50 });
  const waiting = tasks.flatMap(({ item, waitsOn }) => (waitsOn.length === 0 ? [] : [[item.key, waitsOn]]));
  assert.deepEqual(waiting, [['HARB-4', ['HARB-1', 'ZZ-1']]]);
});

/** A task whose work has begun. */
const BEGUN: Partial<GanttItem> = { status: 'In Progress', cat: 'progress', state: 'progress' };

/** A task closed to the person at the other end. */
const CLOSED: Partial<TaskLink> = { id: null, to: null, closed: true };

test.each<[string, Partial<TaskLink>, GanttItem, readonly unknown[]]>([
  ['a beginning that has not come holds it', { kind: 'startAfterStart' }, makeFindable('HARB-2'), ['HARB-2']],
  ['a beginning that has come does not', { kind: 'startAfterStart' }, makeFindable('HARB-2', BEGUN), []],
  ['the end of another holds its own end alone', { kind: 'endAfterEnd' }, makeFindable('HARB-2'), []],
  ['one it is related to holds nothing', { kind: 'related' }, makeFindable('HARB-2'), []],
  ['one closed to the person holds it by no key', { ...CLOSED, open: true }, makeFindable('HARB-2'), [null]],
  ['one closed to the person that is over does not', { ...CLOSED, open: false }, makeFindable('HARB-2'), []],
])('AC3: a task is found as waiting by its links: %s', (_why, over, other, waitsOn) => {
  const links = [{ ...makeKeptLink({ from: 'HARB-1', to: 'HARB-2' }), ...over }];
  const plan = makeSearched([makeFindable('HARB-1'), other], { links });
  const found = tasksFound(plan, { words: 'HARB-1' }, { skip: 0, limit: 1 });
  const free = keysFound(plan, { words: 'HARB-1', waitsOnNothing: true });
  assert.deepEqual([found.tasks[0]?.waitsOn, free], [waitsOn, waitsOn.length === 0 ? ['HARB-1'] : []]);
});

test('AC2: those that wait on nothing are neither finished nor held by a task, a status or an answer', () => {
  const plan = makeSearched(makeHeldUp());
  assert.deepEqual(
    [keysFound(plan, { waitsOnNothing: true }), keysFound(plan, { waitsOnNothing: false }).length],
    [['HARB-1', 'HARB-5', 'HARB-8'], 8],
  );
});

test('AC2: without words the higher priority comes first, none said as the usual one, then the older', () => {
  const made = { by: 'pm-1', comment: null };
  const plan = makeSearched([
    makeFindable('HARB-10', { created: null }),
    makeFindable('HARB-9', { created: null }),
    makeFindable('HARB-8', { priority: 'low', created: '2026-01-01' }),
    makeFindable('HARB-7', { made: { ...made, at: '2026-11-02T09:00' }, created: '2026-11-02' }),
    makeFindable('HARB-6', { made: { ...made, at: '2026-11-02T15:00' }, created: '2026-11-02' }),
    makeMilestone({ key: 'HARB-5', created: '2026-11-01' }),
    makeFindable('HARB-4', { priority: null, created: '2026-11-03' }),
    makeFindable('HARB-3', { priority: 'high', created: '2026-12-01' }),
  ]);
  const order = ['HARB-3', 'HARB-5', 'HARB-7', 'HARB-6', 'HARB-4', 'HARB-9', 'HARB-10', 'HARB-8'];
  assert.deepEqual(keysFound(plan, {}), order);
});

/** Five tasks made on one day, the last one first. */
const makeFive = (): GanttPlan => makeSearched(['5', '4', '3', '2', '1'].map((at) => makeFindable(`HARB-${at}`)));

test('AC3: a page tells how many there are and where the next one starts, the last one that there is none', () => {
  const page = (skip: number, limit: number): unknown[] => {
    const { total, next, tasks }: TasksFound = tasksFound(makeFive(), { words: 'checkout' }, { skip, limit });
    return [total, next, tasks.map(({ item }) => item.key)];
  };
  assert.deepEqual(
    [page(0, 2), page(2, 2), page(4, 2), page(3, 2), page(9, 2)],
    [
      [5, 2, ['HARB-1', 'HARB-2']],
      [5, 4, ['HARB-3', 'HARB-4']],
      [5, null, ['HARB-5']],
      [5, null, ['HARB-4', 'HARB-5']],
      [5, null, []],
    ],
  );
});

test('AC1: each task found comes with who does it, by the id where the plan does not list them', () => {
  const items = ['pm-1', null, 'dev-9'].map((assignee, at) => makeFindable(`HARB-${String(at)}`, { assignee }));
  const { tasks } = tasksFound(makeSearched(items), {}, { skip: 0, limit: 20 });
  assert.deepEqual(
    tasks.map(({ doneBy }) => doneBy),
    ['Omar Lind', null, 'dev-9'],
  );
});
