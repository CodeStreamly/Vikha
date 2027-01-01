// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of the workspace's priorities a project works with, given to it over HTTP by who may change its plan, its tasks
 * and its issues: its tasks moved with their history, a new one getting the first, and each refusal with its status and
 * its kind and nothing kept.
 *
 * @remarks
 * Dana signs in (`test/ranking.ts`); «Harbor» and «Pier» are kept in Vikha, every other project is the tracker's.
 */
import assert from 'node:assert/strict';
import type { WorkspaceSettings } from '../../src/domain/workspace.ts';
import { test } from 'vitest';
import { z } from 'zod';
import { posted, read } from '../authorizing.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWork } from '../memoryWork.ts';
import { makeTaskChanging, makeTaskAdding } from '../ownTasks.ts';
import { makeChoice, makePriorityGiven } from '../priorities.ts';
import { makeAdding, makeAsked, makeMaker } from '../ownProjects.ts';
import { gives, makeGiveBody, ranked, rankedTasks, statusesOf, wordless } from '../ranking.ts';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { HARBOR, saved, sent, tasking } from '../tasking.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The project a choice is answered with. */
const PROJECT = z.object({ project: z.looseObject({}) });

/** The priority of a task and the lines of its history. */
const MOVED = z.object({
  priority: z.string(),
  history: z.array(z.object({ field: z.string(), from: z.unknown(), to: z.unknown() })),
});

/** «Harbor» given `high` and `low`, one task of `normal` told. */
const GIVEN = makePriorityGiven({ priorities: makeChoice(), moves: [{ from: 'normal', to: 'low', n: 1 }] });

test('#808 AC2: a project works with what it is given, its tasks moved with their lines and a new one getting its first', async () => {
  const dana = await tasking();
  await rankedTasks(dana, 'normal', 'high');
  const [status, answer] = await gives(dana, 'harbor', GIVEN);
  await rankedTasks(dana, null);
  const { choice, tasks, history } = await ranked(dana);
  assert.partialDeepStrictEqual([status, answer], [200, { project: { id: 'harbor', priorities: makeChoice() } }]);
  assert.deepEqual([choice, tasks], [makeChoice(), { 'HARB-1': 'low', 'HARB-2': 'high', 'HARB-3': 'low' }]);
  const line = { ...{ field: 'priority', from: 'normal', to: 'low' }, ...{ by: 'dev-1', comment: 'agreed' } };
  assert.partialDeepStrictEqual(history, { 'HARB-1': [line], 'HARB-2': [], 'HARB-3': [] });
});

test('#808 AC2: a project given all of them again says so, and another project is not touched', async () => {
  const dana = await tasking();
  await gives(dana, 'harbor', makePriorityGiven({ ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 0 }] }));
  const [status, answer] = await gives(dana, 'harbor', makePriorityGiven({ seen: makeChoice() }));
  assert.equal(status, 200);
  assert.equal('priorities' in PROJECT.parse(answer).project, false);
  assert.deepEqual([(await ranked(dana))['choice'], (await ranked(dana, 'pier'))['choice']], [undefined, undefined]);
});

test('#808 AC3: a task is saved with a priority of its own project only', async () => {
  const dana = await tasking();
  await gives(dana, 'harbor', { ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 0 }] });
  const answers = [
    await sent(dana, '', makeTaskAdding({ priority: 'normal' })),
    await sent(dana, '', makeTaskAdding({ priority: 'none' })),
  ];
  assert.deepEqual(answers.map(wordless), [
    [422, { field: 'priority', kind: 'project' }],
    [422, { field: 'priority', kind: 'gone' }],
  ]);
});

test('#808 AC4: a task sent to a project that does not work with its priority gets the nearest, with a line', async () => {
  const dana = await tasking();
  await gives(dana, 'harbor', { ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 0 }] });
  const { key } = await saved(dana, '', makeTaskAdding({ project: 'pier' }));
  const moved = await saved(dana, `/${key}`, makeTaskChanging({ project: 'pier' }, { project: 'harbor' }));
  const { priority, history } = MOVED.parse(moved);
  const lines = history.filter(({ field }) => field === 'priority');
  assert.deepEqual([priority, lines], ['low', [{ field: 'priority', from: 'normal', to: 'low' }]]);
});

test('#808 AC5: a choice of none and one made on what is another now are refused, and nothing is kept', async () => {
  const dana = await tasking();
  await rankedTasks(dana, 'normal');
  const answers = [
    await gives(dana, 'harbor', { ...GIVEN, priorities: makeChoice({ ids: [], first: '' }), moves: [] }),
    await gives(dana, 'harbor', { ...GIVEN, priorities: makeChoice({ notes: { high: 'x'.repeat(201) } }) }),
    await gives(dana, 'harbor', { ...GIVEN, seen: makeChoice() }),
    await gives(dana, 'harbor', { ...GIVEN, moves: [] }),
    await gives(dana, 'harbor', { ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 2 }] }),
  ];
  const changed = [409, { kind: 'changed' }];
  assert.deepEqual(answers.map(wordless), [
    [422, { field: 'ids', kind: 'none' }],
    [422, { field: 'note', kind: 'long' }],
    ...[changed, changed, changed],
  ]);
  const { choice, tasks } = await ranked(dana);
  assert.deepEqual([choice, tasks], [undefined, { 'HARB-1': 'normal' }]);
});

test('#808 AC5: a choice of none says so at its field though it tells where the tasks of every priority go', async () => {
  const none = makeChoice({ ids: [], first: '' });
  const answer = await gives(await tasking(), 'harbor', { ...GIVEN, priorities: none });
  assert.deepEqual(wordless(answer), [422, { field: 'ids', kind: 'none' }]);
});

test('#808 AC2: a project leaves several priorities out at once, no task of any shown', async () => {
  const dana = await tasking();
  const high = makeChoice({ ids: ['high'], first: 'high' });
  const moves = ['normal', 'low'].map((from) => ({ from, to: 'high', n: 0 }));
  const [status] = await gives(dana, 'harbor', { ...GIVEN, priorities: high, moves });
  assert.deepEqual([status, (await ranked(dana))['choice']], [200, high]);
});

test('#808 AC2: a project given its priorities is answered as it is called, without its rank and its people', async () => {
  const dana = await tasking();
  await rankedTasks(dana, 'normal');
  const [, answer] = await gives(dana, 'harbor', GIVEN);
  const told = Object.keys(PROJECT.parse(answer).project);
  assert.deepEqual(told.toSorted(), ['code', 'deadline', 'id', 'log', 'name', 'own', 'priorities', 'start']);
});

test('#808 AC7: who changes the plan, the tasks and the issues of a project gives it its priorities, nobody else', async () => {
  const moves = [{ from: 'normal', to: 'low', n: 0 }];
  const statuses: number[] = [];
  for (const dana of [
    HARBOR,
    { role: 'member' } as const,
    { role: 'manager', access: { areas: { chart: 'view' } } } as const,
    { role: 'manager', access: { areas: { tasks: 'view' } } } as const,
  ]) {
    statuses.push((await gives(await tasking(dana), 'harbor', { ...GIVEN, moves }))[0]);
  }
  assert.deepEqual(statuses, [200, 403, 403, 403]);
});

test('#808 AC7: a project they do not see is told as none there is, and one of a tracker chooses none', async () => {
  const dana = await tasking(HARBOR);
  const [hidden] = await gives(dana, 'pier', GIVEN);
  const [none] = await gives(await tasking(), 'nosuch', GIVEN);
  const tracked = await gives(await tasking(), 'acmewebsite', { ...GIVEN, moves: [] });
  const error = 'Its tasks are read from a tracker with the priorities it has there: it chooses none here';
  assert.deepEqual([hidden, none, tracked], [404, 404, [422, { error }]]);
});

test('#808 AC7: one who changes the tasks of a project but does not see them is told none, and they move all the same', async () => {
  const dana = await tasking({ role: 'member' });
  await rankedTasks(dana, 'normal');
  const row = { do: ['change'], whose: 'all' } as const;
  dana.members.held.push({ id: 'member', name: null, can: { plan: row, tasks: row, risks: row } });
  const told = await gives(dana, 'harbor', GIVEN);
  const untold = await gives(dana, 'harbor', { ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 0 }] });
  dana.members.held.pop();
  assert.deepEqual([wordless(told), untold[0]], [[409, { kind: 'changed' }], 200]);
  assert.deepEqual((await ranked(dana))['tasks'], { 'HARB-1': 'low' });
});

test('a choice of another shape is refused before anything is read', async () => {
  const dana = await tasking();
  const [moves] = [GIVEN.moves];
  const choices = [
    makeChoice({ first: 'normal' }),
    makeChoice({ ids: ['high', 'high'], first: 'high' }),
    { ids: ['high'], first: 'high' },
  ];
  const bodies = [
    ...choices.map((priorities) => ({ ...makeGiveBody({ ...GIVEN, moves: [] }), project: { priorities } })),
    makeGiveBody({ ...GIVEN, moves: [...moves, ...moves] }),
    makeGiveBody({ ...GIVEN, moves: [{ from: 'normal', to: 'normal', n: 0 }] }),
    { ...makeGiveBody(GIVEN), project: { name: 'Harbor', priorities: null } },
  ];
  const statuses = await statusesOf(bodies, (body) => gives(dana, 'harbor', body));
  assert.deepEqual(
    statuses,
    bodies.map(() => 400),
  );
});

test('a reason for a choice is as long as the workspace’s history keeps, and a longer one is a malformed request', async () => {
  const dana = await tasking();
  const body = makeGiveBody({ ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 0 }] });
  const saying = (comment: string): object => ({
    ...body,
    change: { action: 'priority.give', by: 'dev-1', comment, summary: '' },
  });
  const statuses = [
    (await gives(dana, 'harbor', saying('x'.repeat(2001))))[0],
    (await gives(dana, 'harbor', saying('x'.repeat(2000))))[0],
  ];
  assert.deepEqual(statuses, [400, 200]);
});

test('#808 AC2: a project deleted since the plan was read is told as none there is, and nothing is kept', async () => {
  const served = await services(folder(), new KeptReports());
  await served.projects.add(makeMaker(), makeAsked(), makeAdding());
  const { work } = served;
  assert.ok(work instanceof MemoryWork);
  work.ranked = { ...work.ranked, projects: () => new Set() };
  const { copy: workspace } = await openKeptCopy({ settings: makeWorkspaceSettings({ owner: makeEmail('nadia') }) });
  const app = makeApp({ ...served, workspace }, { static: folder(), hosts: new Set() });
  const body = makeGiveBody({ ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 0 }] });
  const [status] = await read(await app.fetch(posted('/api/projects/harbor', body)));
  assert.deepEqual([status, work.lines, work.lists.choices.size], [404, [], 0]);
});

/** The answer to «Harbor» given its choice by this person on a copy nobody signs in to, and the lines kept of it. */
async function givenBy(by: string, settings: Partial<WorkspaceSettings>): Promise<unknown> {
  const served = await services(folder(), new KeptReports());
  const { copy: workspace } = await openKeptCopy({ settings: makeWorkspaceSettings(settings) });
  await served.projects.add(makeMaker(), makeAsked(), makeAdding());
  const app = makeApp({ ...served, workspace }, { static: folder(), hosts: new Set() });
  const body = makeGiveBody({ ...GIVEN, moves: [{ from: 'normal', to: 'low', n: 0 }] });
  const change = { action: 'priority.give', by, comment: '', summary: '' };
  const [status] = await read(await app.fetch(posted('/api/projects/harbor', { ...body, change })));
  const { work } = served;
  assert.ok(work instanceof MemoryWork);
  return [status, work.lines.map((line) => line.by), work.movers];
}

test('#808 AC7: on a copy nobody signs in to a choice is kept by the person of the plan it names, never by nobody', async () => {
  const answers = [
    await givenBy('dev-1', { owner: makeEmail('nadia') }),
    await givenBy('dev-1', {}),
    await givenBy('nosuch', {}),
    await givenBy('', {}),
  ];
  const [kept, refused] = [
    [200, ['dev-1'], ['dev-1']],
    [422, [], []],
  ];
  assert.deepEqual(answers, [kept, kept, refused, refused]);
});
