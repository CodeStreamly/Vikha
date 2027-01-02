// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's statuses and types over MCP (#241): an agent reads them with their tasks, and adds, changes and
 * removes one for its person by the page's own rules and rights, its line in the history signed as an agent's.
 *
 * @remarks
 * Lumen Works kept none of the starting statuses: «Ideas», «In the cut», «Aired»; «Shoot» is its only type of a task.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { without } from '../../src/domain/recording.ts';
import { app, tool } from '../agent.ts';
import { answerIn, makePlaces } from '../agentPlaces.ts';
import { danasClient, toldBy } from '../grantPeople.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWork } from '../memoryWork.ts';
import { makeLumenWork, makeRoomyWork, makeWorkStatus, makeWorkType, statusCalled, typeCalled } from '../work.ts';
import { roleWith } from '../oneRight.ts';
import { makeLumenTasks, makeWorkingAgent, WHY } from '../workingAgent.ts';

/** What the line in the history of each change says. */
function lines(work: MemoryWork): string[] {
  return work.lines.map(({ summary }) => summary);
}

/** What the lists are read as, the kinds of links beside them. */
const LISTS_READ = z.looseObject({ links: z.array(z.unknown()).length(8) });

test('AC1 AC2: the lists are read with how many of the tasks the person sees each entry has', async () => {
  const [all, some] = [
    await makeWorkingAgent({ dana: {} }),
    await makeWorkingAgent({ dana: { access: { projects: ['site'] } } }),
  ];
  const { statuses, types } = makeLumenWork();
  const counted = (tasks: readonly number[], own: readonly number[]): unknown => ({
    statuses: statuses.map((one, at) => ({ ...one, tasks: tasks[at] })),
    types: types.map((one, at) => ({ ...one, tasks: own[at] })),
    priorities: USUAL_PRIORITIES.priorities.map((one) => ({ ...one, tasks: 0 })),
    ...{ priority: 'normal', projects: [] },
  });
  const listsOf = async ({ call }: typeof all): Promise<unknown> =>
    without(LISTS_READ.parse((await call('read_statuses_and_types'))[1]), ['links']);
  assert.deepEqual(
    [await listsOf(all), await listsOf(some)],
    [counted([2, 0, 2], [1, 2, 1]), counted([2, 0, 1], [1, 2, 0])],
  );
});

test('AC1: a status an agent adds is answered with the lists and signed on behalf of its person', async () => {
  const { work, call } = await makeWorkingAgent();
  const [isError, answer] = await call('add_status', { name: ' On hold ', means: 'waiting', ...WHY });
  const kept = makeWorkStatus({ id: 'new-1', name: 'On hold', means: 'waiting' });
  assert.equal(isError, false);
  assert.partialDeepStrictEqual(answer, { statuses: [{}, {}, { ...kept, tasks: 0 }, {}] });
  assert.deepEqual(
    [statusCalled(work.lists, 'On hold'), work.lines],
    [kept, [{ by: makeEmail(), comment: WHY.comment, summary: 'Agent on behalf of Dana: Added the status «On hold»' }]],
  );
  assert.deepEqual(work.movers, ['dev-1']);
});

test('AC2: a type an agent adds goes through the statuses it names, each once, or through every one', async () => {
  const { work, call } = await makeWorkingAgent();
  await call('add_type', { name: 'Edit', level: 'sub', statuses: ['ideas', ' AIRED', 'Aired'], ...WHY });
  await call('add_type', { name: 'Interview', level: 'task', statuses: null, ...WHY });
  assert.deepEqual(
    [typeCalled(work.lists, 'Edit'), typeCalled(work.lists, 'Interview'), lines(work)],
    [
      makeWorkType({ id: 'new-1', name: 'Edit', level: 'sub', statuses: ['ideas', 'aired'] }),
      makeWorkType({ id: 'new-2', name: 'Interview' }),
      ['Agent on behalf of Dana: Added the type «Edit»', 'Agent on behalf of Dana: Added the type «Interview»'],
    ],
  );
});

test('AC3: a rename keeps the id and what was not said, and a repeat of it changes nothing', async () => {
  const { work, call } = await makeWorkingAgent();
  const renamed = { status: 'in the CUT', name: 'Montage', ...WHY };
  await call('change_status', renamed);
  await call('change_status', { ...renamed, status: 'cut' });
  await call('change_status', { status: 'Montage', means: 'review', ...WHY });
  await call('change_type', { type: 'Shoot', name: 'Filming', ...WHY });
  await call('change_type', { type: 'Filming', statuses: null, ...WHY });
  assert.deepEqual(
    [statusCalled(work.lists, 'cut'), typeCalled(work.lists, 'shoot'), lines(work)],
    [
      makeWorkStatus({ id: 'cut', name: 'Montage', means: 'review' }),
      makeWorkType({ id: 'shoot', name: 'Filming' }),
      [
        'Agent on behalf of Dana: Renamed the status «In the cut» to «Montage»',
        'Agent on behalf of Dana: Changed the status «Montage»: it means «review» now',
        'Agent on behalf of Dana: Renamed the type «Shoot» to «Filming»',
        'Agent on behalf of Dana: Changed the type «Filming»: its tasks go through every status now',
      ],
    ],
  );
});

test('AC4: a status or a type that tasks have is asked where they go, with how many, and stays', async () => {
  const { work, call } = await makeWorkingAgent({ lists: makeRoomyWork() });
  const asked = [
    await call('remove_status', { status: 'Pitches', ...WHY }),
    await call('remove_type', { type: 'Shoot', ...WHY }),
  ];
  const ask = 'ask the person where they go and say it in "to"';
  const there = '«Ideas» (ideas), «In the cut» (cut), «Aired» (aired)';
  assert.deepEqual(
    [asked, work.lines],
    [
      [
        [true, `The status «Pitches» has tasks (2): ${ask}. There are: ${there}`],
        [true, `The type «Shoot» has tasks (2): ${ask}. There are: «Interview» (interview)`],
      ],
      [],
    ],
  );
});

test('one who does not see every task whole changes no list, and is told of no task', async () => {
  const { client, call, work } = await makeWorkingAgent({ dana: { role: 'member' }, lists: makeRoomyWork() });
  client.members.held.push(roleWith(['settings.change']));
  const refused = [true, "Only a person who sees every project changes the workspace's settings"];
  assert.deepEqual([await call('remove_status', { status: 'Pitches', ...WHY }), work.lines], [refused, []]);
});

test('AC4: a status or a type that tasks have goes once it is said where they go', async () => {
  const { work, call } = await makeWorkingAgent({ lists: makeRoomyWork() });
  await call('remove_status', { status: 'Pitches', to: 'ideas', ...WHY });
  await call('remove_type', { type: 'Shoot', to: 'interview', ...WHY });
  assert.deepEqual(
    [work.lists.statuses.map(({ id }) => id), work.lists.types.map(({ id }) => id), lines(work)],
    [
      ['ideas', 'cut', 'aired'],
      ['epic', 'interview', 'subtask'],
      [
        'Agent on behalf of Dana: Removed the status «Pitches»; its tasks go to «Ideas»',
        'Agent on behalf of Dana: Removed the type «Shoot»; its tasks go to «Interview»',
      ],
    ],
  );
});

test('AC4: what no task has goes without a word of where', async () => {
  const { work, call } = await makeWorkingAgent();
  const [isError] = await call('remove_status', { status: 'In the cut', ...WHY });
  assert.deepEqual([isError, lines(work)], [false, ['Agent on behalf of Dana: Removed the status «In the cut»']]);
});

test('AC5: what work could not go on after is refused in words, and nothing is kept', async () => {
  const { work, call } = await makeWorkingAgent();
  const last = 'It is the last one: tasks need a status to start with, one to finish with, and a type on every level';
  const [taken, ends] = [
    'Another one in this list has this name',
    'Work must be able to start and to finish in the statuses of a type',
  ];
  const refused = [
    await call('add_status', { name: '  ', means: 'todo', ...WHY }),
    await call('add_type', { name: 'SHOOT', level: 'task', statuses: null, ...WHY }),
    await call('change_status', { status: 'ideas', name: 'aired', ...WHY }),
    await call('remove_status', { status: 'ideas', ...WHY }),
    await call('remove_status', { status: 'aired', to: 'ideas', ...WHY }),
    await call('change_status', { status: 'aired', means: 'review', ...WHY }),
    await call('remove_type', { type: 'shoot', ...WHY }),
    await call('change_type', { type: 'shoot', statuses: ['ideas', 'cut'], ...WHY }),
  ];
  assert.deepEqual(
    refused,
    ['It needs a name', taken, taken, last, last, last, last, ends].map((words) => [true, words]),
  );
  assert.deepEqual([work.lists, work.lines], [{ ...USUAL_KEPT, ...makeLumenWork() }, []]);
});

test('AC4 AC5: a status a type could not do without goes only with one said in its place, which the type takes', async () => {
  const lumen = makeLumenWork();
  const spare = makeWorkStatus({ id: 'spare', name: 'Spare', means: 'todo' });
  const { work, call } = await makeWorkingAgent({ lists: { ...lumen, statuses: [...lumen.statuses, spare] } });
  assert.deepEqual(await call('remove_status', { status: 'ideas', ...WHY }), [
    true,
    'A type goes through it and could not start or finish without it',
  ]);
  const [isError] = await call('remove_status', { status: 'ideas', to: 'spare', ...WHY });
  assert.deepEqual([isError, typeCalled(work.lists, 'shoot').statuses], [false, ['spare', 'aired']]);
});

test('AC7: one who may not change the settings, or does not see every project, reads the lists and changes none', async () => {
  const access = { projects: ['site'], areas: { settings: 'edit' } } as const;
  const [barred, limited] = [
    await makeWorkingAgent({ dana: { role: 'manager' } }),
    await makeWorkingAgent({ dana: { role: 'manager', access } }),
  ];
  const adding = { name: 'On hold', means: 'waiting', ...WHY };
  const answered = await barred.call('read_statuses_and_types');
  assert.deepEqual(
    [answered[0], await barred.call('add_status', adding), await limited.call('add_status', adding)],
    [
      false,
      [true, 'The person who allowed this client may not edit the settings of this workspace'],
      [true, "Only a person who sees every project changes the workspace's settings"],
    ],
  );
  assert.deepEqual([barred.work.lines, limited.work.lines], [[], []]);
});

/** Every tool that changes the lists, with what it takes to work. */
const CHANGES: readonly (readonly [string, object])[] = [
  ['add_status', { name: 'On hold', means: 'waiting' }],
  ['add_type', { name: 'Interview', level: 'task', statuses: null }],
  ['change_status', { status: 'cut', name: 'Montage' }],
  ['change_type', { type: 'shoot', name: 'Filming' }],
  ['remove_status', { status: 'cut' }],
  ['remove_type', { type: 'shoot' }],
];

test('AC7: every tool that changes the lists needs the settings’ right, and a client that may write', async () => {
  const { call, work } = await makeWorkingAgent({ dana: { role: 'manager' } });
  const reader = await danasClient('read', { dana: { role: 'owner' }, swapped: { work } });
  const barred = await Promise.all(CHANGES.map(([name, args]) => call(name, { ...args, ...WHY })));
  const readOnly = await Promise.all(CHANGES.map(([name, args]) => toldBy(reader, name, { ...args, ...WHY })));
  const words =
    'This client may only read: the person who connected it can let it record changes in Settings → Connections';
  assert.deepEqual(
    [barred, readOnly, work.lines],
    [
      CHANGES.map(() => [true, 'The person who allowed this client may not edit the settings of this workspace']),
      CHANGES.map(() => words),
      [],
    ],
  );
});

test('AC7: a client whose person may see neither the chart nor the tasks reads the lists, counted by the tasks sent', async () => {
  const { call } = await makeWorkingAgent({ dana: { access: { areas: { chart: 'none', tasks: 'none' } } } });
  const [isError, lists] = await call('read_statuses_and_types');
  const { statuses } = z.object({ statuses: z.array(z.object({ id: z.string(), tasks: z.number() })) }).parse(lists);
  assert.deepEqual(
    [isError, statuses.map(({ id, tasks }) => [id, tasks])],
    [
      false,
      [
        ['ideas', 0],
        ['cut', 0],
        ['aired', 1],
      ],
    ],
  );
});

test('with the workspace’s key a change is kept by the person of the plan it names, and by nobody else', async () => {
  const work = new MemoryWork(makeLumenWork());
  const fetch = await app(undefined, { work });
  const adding = { name: 'On hold', means: 'waiting', ...WHY };
  const refused = await tool(fetch, 'add_status', { ...adding, by: 'nobody' });
  await tool(fetch, 'add_status', adding);
  assert.deepEqual(
    [refused, work.lines],
    ['who enters it is not a person of the plan', [{ ...WHY, summary: 'Agent: Added the status «On hold»' }]],
  );
});

test('a change lands in the workspace named and in no other', async () => {
  const [acme, quillbrook] = await makePlaces();
  const over = (place: typeof acme, work: MemoryWork): typeof acme => ({
    ...place,
    services: { ...place.services, work },
  });
  const [ours, theirs] = [new MemoryWork(), new MemoryWork(makeLumenWork())];
  const both = [over(acme, ours), over({ ...quillbrook, caller: acme.caller }, theirs)] as const;
  const { texts } = await answerIn(both, 'change_status', {
    ...{ status: 'cut', name: 'Montage', workspace: 'quillbrook' },
    ...WHY,
  });
  assert.deepEqual(
    [JSON.parse(texts[1] ?? ''), ours.lists, statusCalled(theirs.lists, 'cut').name],
    [{ workspace: { name: 'Quillbrook', address: 'quillbrook' } }, USUAL_KEPT, 'Montage'],
  );
});

test('the tasks an agent’s change is answered with are those of the whole workspace', async () => {
  const { call } = await makeWorkingAgent({ items: makeLumenTasks().slice(0, 2) });
  const [, answer] = await call('change_status', { status: 'cut', name: 'Montage', ...WHY });
  assert.partialDeepStrictEqual(answer, { statuses: [{ tasks: 2 }, { name: 'Montage', tasks: 0 }, { tasks: 0 }] });
});
