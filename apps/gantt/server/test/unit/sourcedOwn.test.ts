// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tasks kept in Vikha as the plan draws them: beside a tracker's, in their own project, by their level and meaning. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { USUAL_KEPT, type RankedWork } from '../../src/domain/keptWork.ts';
import type { OwnTaskTold } from '../../src/domain/ownTasks.ts';
import { buildPlan } from '../../src/domain/plan.ts';
import { historyStartOf } from '../../src/domain/planDates.ts';
import { projectOf } from '../../src/domain/projects.ts';
import { lastChanged, sourcedOwn } from '../../src/domain/sourcedOwn.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import { workCounted } from '../../src/domain/workCounts.ts';
import { makeLinkLine } from '../links.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeChangeMade, makeFamily, makeMoved, makeOwnTask, makeTold, makeWholeDraft, NOW } from '../ownTasks.ts';
import { makeKept } from '../priorities.ts';
import { sourcedTasks, team } from '../support.ts';

/** The task as it is drawn, before its milestone is known, over the usual lists unless others are said. */
function drawn(task: OwnTaskTold, work: RankedWork = USUAL_KEPT): SourcedTask['item'] {
  const [sourced] = sourcedOwn({ tasks: [task], work });
  assert.ok(sourced !== undefined);
  return sourced.item;
}

test('AC2: everything given to a task is on the plan, with its maker, comments and history, but what it blocks: its links say it', () => {
  const full = makeWholeDraft({ kind: 'subtask', parent: 'ACME-2', state: 'progress', blockedNote: null });
  const said = { id: 'c-1', at: NOW, by: 'pm-1', text: 'Hi' };
  const line = { field: 'title', from: 'Cart', to: 'Checkout', ...makeChangeMade() } as const;
  const agentsBy = { by: 'pm-1', at: NOW };
  const made = { by: 'dev-1', at: '2026-12-01T09:00', comment: 'agreed', agent: 'Claude' };
  const task = makeOwnTask('ACME-3', full, { estimateAt: '2026-12-02', formerKeys: ['OLD-1'], agentsBy, made });
  const { kind, state, title, project, parent, start, due, assignee, estimate, ...more } = full;
  const { blockedNote, ...rest } = more;
  assert.equal(blockedNote, null);
  assert.deepEqual(drawn(makeTold(task, { history: [line], comments: [said] })), {
    ...{ key: 'ACME-3', type: 'subtask', kind, kindName: null, state, statusName: null, column: null },
    ...{
      priorityName: null,
      title,
      project,
      parent,
      epic: null,
      start,
      due,
      assignee,
      estimate,
      blocks: [],
      spent: null,
    },
    ...{ status: 'In Progress', cat: 'progress', created: '2026-12-01', closed: null },
    ...{ history: [line], comments: [said], estimateAt: '2026-12-02', formerKeys: ['OLD-1'], agentsBy, made },
    ...rest,
  });
});

test('a type and a status of the workspace’s own are drawn by their level and their meaning, with their names', () => {
  const work: RankedWork = {
    ...USUAL_KEPT,
    statuses: [{ id: 's-1', name: 'Asked', means: 'waiting' }],
    types: [{ id: 't-1', name: 'Question', level: 'sub', statuses: null }],
  };
  const [sourced] = sourcedOwn({ tasks: [makeTold(makeOwnTask('ACME-1', { kind: 't-1', state: 's-1' }))], work });
  const { type, kindName, status, statusName, column, cat } = sourced?.item ?? drawn(makeTold(makeOwnTask('ACME-2')));
  assert.deepEqual(
    [type, kindName, status, statusName, column, cat],
    ['subtask', 'Question', 'In Progress', 'Asked', 'waiting', 'progress'],
  );
});

test('a task is drawn with the name the workspace gave its priority, and with none for one it never renamed', () => {
  const tasks = ['critical', 'normal', null].map((priority) => makeTold(makeOwnTask('ACME-1', { priority })));
  assert.deepEqual(
    tasks.map((task) => drawn(task, makeKept()).priorityName),
    ['Critical', null, null],
  );
});

test('the hours left nobody said are worked out of the estimate once the work started', () => {
  const going = makeOwnTask('ACME-1', { kind: 'subtask', state: 'progress', estimate: 8 });
  assert.deepEqual([drawn(makeTold(going)).remaining, drawn(makeTold(makeOwnTask('ACME-2'))).remaining], [8, null]);
});

test('a blocked task is blocked since it last became so, else since it was made, with its reason or none', () => {
  const task = makeOwnTask('ACME-1', { state: 'blocked', blockedNote: 'The bank' });
  const status = { field: 'status', from: 'To Do', to: 'Blocked', toMeans: 'blocked' } as const;
  const lines = [
    { ...status, fromMeans: 'todo', ...makeChangeMade({ at: '2026-12-02T10:00' }) } as const,
    { ...status, fromMeans: 'progress', ...makeChangeMade({ at: '2026-12-04T10:00' }) } as const,
    { ...status, from: 'Held', fromMeans: 'blocked', ...makeChangeMade({ at: '2026-12-05T10:00' }) } as const,
  ];
  const [moved, made] = [
    drawn(makeTold(task, { history: lines })),
    drawn(makeTold(makeOwnTask('A-1', { state: 'blocked' }))),
  ];
  assert.deepEqual([moved.blockedSince, moved.blockedNote], ['2026-12-04', 'The bank']);
  assert.deepEqual([made.blockedSince, made.blockedNote], ['2026-12-01', null]);
  assert.equal('formerKeys' in made, false);
  assert.equal('blockedSince' in drawn(makeTold(makeOwnTask('ACME-2'))), false);
});

test('a task whose status came to mean blocked is blocked since that day, and no line says the status became itself', () => {
  const task = makeOwnTask('ACME-1', { state: 'blocked' });
  const status = { field: 'status', fromMeans: 'review', toMeans: 'blocked', ...makeChangeMade() } as const;
  const held = drawn(makeTold(task, { history: [{ ...status, from: 'Held', to: 'Held' }] }));
  assert.deepEqual([held.blockedSince, held.history], ['2026-12-03', []]);
  const told = [
    { ...status, from: 'In Review', to: 'Blocked' },
    { ...status, from: 'In Progress', to: 'In Progress', fromMeans: 'progress', toMeans: 'progress' } as const,
    { field: 'title', from: 'Held', to: 'Held', ...makeChangeMade() } as const,
  ];
  assert.deepEqual(drawn(makeTold(task, { history: told })).history, told);
});

test('whom a task is given to and who answers for it are named with it, by their ids where nobody knows more', () => {
  const [sourced] = sourcedOwn({
    tasks: [makeTold(makeOwnTask('ACME-1', { kind: 'epic', assignee: 'gone-1', owner: 'gone-2' }))],
    work: USUAL_KEPT,
  });
  assert.deepEqual(sourced?.people, [
    { id: 'gone-1', name: 'gone-1' },
    { id: 'gone-2', name: 'gone-2' },
  ]);
  assert.deepEqual(sourcedOwn({ tasks: [makeTold(makeOwnTask('ACME-1'))], work: USUAL_KEPT })[0]?.people, []);
});

test('AC1: its tasks stand in the project kept in Vikha, under their milestone, beside the tracker’s', () => {
  const own = sourcedOwn({ tasks: makeFamily().map((task) => makeTold(task)), work: USUAL_KEPT });
  const [today, asOf] = ['2026-12-03', NOW];
  const known = [makeHarbor()];
  const plan = buildPlan({
    tasks: [...sourcedTasks(), ...own],
    links: [],
    team: team(),
    known,
    priorities: {},
    today,
    asOf,
    taskUrlBase: '',
  });
  assert.deepEqual(
    plan.items.filter(({ project }) => project === 'harbor').map(({ key, epic, parent }) => [key, epic, parent]),
    [
      ['ACME-1', null, null],
      ['ACME-2', 'ACME-1', 'ACME-1'],
      ['ACME-3', 'ACME-1', 'ACME-2'],
    ],
  );
  assert.ok(plan.items.some(({ project }) => project !== 'harbor'));
});

test('a task whose project is not among those known is drawn in none, never in one of the same name', () => {
  const [lost] = sourcedOwn({ tasks: [makeTold(makeOwnTask('ACME-1', { project: 'gone' }))], work: USUAL_KEPT });
  assert.ok(lost !== undefined);
  const sources = { team: team(), known: [makeHarbor()], priorities: {}, today: '2026-12-03' };
  assert.deepEqual(buildPlan({ ...sources, tasks: [lost], links: [], asOf: NOW, taskUrlBase: '' }).items, []);
  assert.equal(projectOf([makeHarbor()])(lost), null);
  assert.equal(
    'keptIn' in (sourcedOwn({ tasks: [makeTold(makeOwnTask('A-1', { project: null }))], work: USUAL_KEPT })[0] ?? {}),
    false,
  );
});

test('the plan’s history starts on the first day of a task, of whatever time its lines are', () => {
  const line = { field: 'title', from: 'Cart', to: 'Checkout', ...makeChangeMade({ at: '2026-11-02T10:00' }) } as const;
  const item = drawn(makeTold(makeOwnTask('ACME-1'), { history: [line] }));
  assert.equal(historyStartOf([{ ...item, began: null }], '2026-12-03'), '2026-11-02');
});

test('a task is counted in the very status and type it names, whatever it is drawn as', () => {
  const item = drawn(makeTold(makeOwnTask('ACME-1', { kind: 'bug', state: 'progress' })));
  const { statuses, types } = workCounted(USUAL_KEPT, [{ ...item, began: null, status: 'Done', type: 'story' }]);
  const counted = [statuses, types].map((list) => list.filter(({ tasks }) => tasks > 0).map(({ id }) => id));
  assert.deepEqual(counted, [['progress'], ['bug']]);
});

test('AC6: a line of a link is in the plan’s history as it is kept, where its other task stood with it', () => {
  const history = [
    makeLinkLine(),
    makeMoved('todo', 'progress'),
    makeLinkLine({ side: 'to', from: 'ACME-3', to: null }),
  ];
  const [sourced] = sourcedOwn({ tasks: [makeTold(makeOwnTask('ACME-1'), { history })], work: USUAL_KEPT });
  assert.deepEqual(sourced?.item.history, history);
});

test('the tasks changed last when the latest of them did', () => {
  const [first, last] = ['2026-12-02T10:00', '2026-12-04T10:00'];
  const tasks = [first, last, first].map((changedAt) => makeTold(makeOwnTask('ACME-1'), { changedAt }));
  assert.deepEqual(
    [lastChanged({ tasks, work: USUAL_KEPT }), lastChanged({ tasks: [], work: USUAL_KEPT })],
    [last, ''],
  );
});
