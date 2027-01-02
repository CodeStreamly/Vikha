// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save is judged over the plan as it is when it is written, and a reading is narrowed over the very plan it comes with:
 * both reach the records of those who are on their person's projects then.
 *
 * @remarks
 * Dana may do everything on «Pier» alone, with the records of its people, and change the settings. Pat's one task there
 * goes to «Harbor», which she does not see, right before the plan is waited for.
 */
import assert from 'node:assert/strict';
import { ROLE_KINDS, type Role, type RoleKind, type RoleRow } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { toCopy } from '../authorizing.ts';
import { costSent, peopleWorks, type Named } from '../changingWorks.ts';
import { makeAgentCost } from '../factories.ts';
import { fromDana, toldBy } from '../grantPeople.ts';
import { danaWithin, pageAnswer, toolAnswer, WAITING_ID, type Answered, type DanaServed } from '../oneRight.ts';
import { makeAdding, makeAsked, makeMaker } from '../ownProjects.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { taskAskerBy } from '../savers.ts';
import { pageWorks } from '../standingWorks.ts';
import { keptNow } from '../waitingSaves.ts';

/** Every act on the projects a role is given on, and everywhere those on these kinds. */
const canEverywhere = (...kinds: readonly RoleKind[]): Role['can'] =>
  Object.fromEntries(
    ROLE_KINDS.map(({ id, acts }): [RoleKind, RoleRow] => [
      id,
      { do: acts, whose: kinds.includes(id) ? 'all' : 'projects' },
    ]),
  );

/** A procurement of «Pier» that Pat answers for, and a task of it that is Pat's. */
const GIVEN: readonly Named[] = [
  [
    'a procurement they answer for',
    {
      page: costSent('cost.add', { project: 'pier', owner: 'pm-1' }),
      tool: ['record_cost', makeAgentCost({ project: 'pier', owner: 'pm-1' })],
    },
  ],
  [
    'a task given to them',
    {
      page: ['/api/tasks', makeTaskAdding({ project: 'pier', title: 'Basket', assignee: 'pm-1' })],
      tool: ['create_task', { project: 'pier', title: 'Basket', assignee: 'pm-1' }],
    },
  ],
];

/** What an agent is told of somebody, or something, that is not there for its person. */
const gone = (called: string): string => `Nothing called «${called}» is there, or it may not be seen`;

/** What the page and an agent are told of each change once Pat left. */
const TOLD: ReadonlyMap<string, readonly [page: Answered, agent: Answered]> = new Map([
  ['a card changed', [[404, 'no person pm-1 on the chart'], gone('pm-1')]],
  ['time off entered', [[404, 'no time off or person pm-1 on the chart'], gone('pm-1')]],
  ['time off answered', [[404, `no time off or person ${WAITING_ID} on the chart`], gone(WAITING_ID)]],
  ['a procurement they answer for', [[422, 'owner pm-1 is not on the plan'], 'owner pm-1 is not on the plan']],
  [
    'a task given to them',
    [
      [422, 'It is no longer in this workspace: choose another'],
      'assignee: Nobody on the plan has this id: read_people gives them',
    ],
  ],
]);

/** Every change that reaches Pat, with what is told of it once Pat left. */
const WORKS = [...peopleWorks(), ...GIVEN].flatMap(([name, work]) => {
  const told = TOLD.get(name);
  return told === undefined ? [] : [[name, work, told] as const];
});

/** Where the work waits for the plan: as it reads it, or in the plan's line. */
type Wait = 'last' | 'rebuiltAfter';

/** Pat's task of «Pier» sent to «Harbor». */
async function patLeaves({ kept: { tasks } }: DanaServed): Promise<void> {
  const change = makeTaskChanging({ project: 'pier' }, { project: 'harbor' });
  await tasks.change(taskAskerBy('dev-1'), 'PIER-1', change);
}

/** Dana's workspace with Pat on «Pier», her role opening this everywhere. */
async function madeWorkspace(...everywhere: readonly RoleKind[]): Promise<DanaServed> {
  const dana = await danaWithin('pier', canEverywhere('settings', ...everywhere));
  await dana.kept.projects.add(makeMaker(), makeAsked({ name: 'Pier' }), makeAdding({ by: 'dev-1' }));
  const task = makeTaskAdding({ project: 'pier', title: 'Mooring', assignee: 'pm-1' });
  await dana.kept.tasks.add(taskAskerBy('dev-1'), task);
  return dana;
}

/** Pat leaves right before the first such wait. */
function leavingBefore(dana: DanaServed, wait: Wait): void {
  const { plan } = dana.kept;
  const [last, rebuiltAfter] = [plan.last.bind(plan), plan.rebuiltAfter.bind(plan)];
  const left = async (): Promise<void> => {
    Object.assign(plan, { last, rebuiltAfter });
    await patLeaves(dana);
  };
  const waits: Pick<typeof plan, Wait> = {
    last: async (...asked) => left().then(() => last(...asked)),
    rebuiltAfter: async (...asked) => left().then(() => rebuiltAfter(...asked)),
  };
  Object.assign(plan, { [wait]: waits[wait] });
}

/** The people an agent is told of. */
const PEOPLE = z.object({ people: z.array(z.object({ id: z.string() })) });

/** What the workspace keeps. */
const keptIn = (dana: DanaServed): Promise<string> => keptNow(dana, () => dana.kept.plan.last());

/** What is answered to this asked as Pat leaves, and whether anything is kept beside that. */
async function answeredAsLeft(
  ask: (dana: DanaServed) => Promise<Answered>,
  { wait = 'last', everywhere = [] }: { readonly wait?: Wait; readonly everywhere?: readonly RoleKind[] } = {},
): Promise<readonly [Answered, boolean]> {
  const [dana, alone] = [await madeWorkspace(...everywhere), await madeWorkspace(...everywhere)];
  leavingBefore(dana, wait);
  const answer = await ask(dana);
  await patLeaves(alone);
  return [answer, (await keptIn(dana)) !== (await keptIn(alone))];
}

test.each(WORKS)(
  'AC2: %s as they leave the projects of its maker is refused, nothing kept',
  async (_name, work, [page, agent]) => {
    const answers = [
      await answeredAsLeft((dana) => pageAnswer(dana, work.page)),
      await answeredAsLeft((dana) => toolAnswer(dana, work)),
    ];
    assert.deepEqual(answers, [
      [page, false],
      [agent, false],
    ]);
  },
);

test.each(WORKS)('AC4: %s while they are on a project of its maker is kept', async (_name, work) => {
  const answers = [await pageAnswer(await madeWorkspace(), work.page), await toolAnswer(await madeWorkspace(), work)];
  assert.deepEqual(answers, ['done', 'done']);
});

test('AC2: a task given to one who leaves as its save comes to the plan’s line is refused, nothing kept', async () => {
  const answers = GIVEN.slice(1).map(async ([, { page }]) =>
    answeredAsLeft((dana) => pageAnswer(dana, page), { wait: 'rebuiltAfter' }),
  );
  assert.deepEqual(await Promise.all(answers), [[[422, 'It is no longer in this workspace: choose another'], false]]);
});

test('AC2: time off is entered for the people of its maker’s projects alone, though they see everybody’s card', async () => {
  const entered = WORKS.filter(([name]) => name === 'time off entered');
  const answers = entered.map(async ([, { page }]) =>
    answeredAsLeft((dana) => pageAnswer(dana, page), { everywhere: ['people'] }),
  );
  assert.deepEqual(await Promise.all(answers), [[[403, 'Only one who may edit time off does this'], false]]);
});

test('AC2: a task given, told in short, to one who leaves as its save comes to the plan’s line is refused, nothing kept', async () => {
  const given = { task: 'PIER-2', assignee: 'pm-1', answer: 'short' };
  const basket = makeTaskAdding({ project: 'pier', title: 'Basket' });
  const [dana, alone] = [await madeWorkspace(), await madeWorkspace()];
  await Promise.all([dana, alone].map(async ({ kept: { tasks } }) => tasks.add(taskAskerBy('dev-1'), basket)));
  leavingBefore(dana, 'rebuiltAfter');
  const answer = await toolAnswer(dana, { tool: ['change_task', given] });
  await patLeaves(alone);
  assert.deepEqual(
    [answer, await keptIn(dana)],
    ['assignee: Nobody on the plan has this id: read_people gives them', await keptIn(alone)],
  );
});

test('AC2: a note on one who leaves the projects of its maker meanwhile is refused, nothing kept', async () => {
  const notes = pageWorks().filter(([name]) => name === 'a note');
  const answers = notes.map(async ([, { page }]) => answeredAsLeft((dana) => pageAnswer(dana, page)));
  assert.deepEqual(await Promise.all(answers), [[[404, 'no person pm-1 on the chart'], false]]);
});

test('AC3: the shared settings read as one leaves the projects of their reader come without that one’s entry', async () => {
  const dana = await madeWorkspace();
  await dana.kept.settings.keep(JSON.stringify({ hiddenPeople: ['pm-1', 'dev-1'] }), null);
  const read = async (): Promise<unknown> => (await dana.fetch(fromDana(toCopy('/api/settings')))).json();
  const before = await read();
  leavingBefore(dana, 'last');
  assert.deepEqual(
    [before, await read()],
    [
      { settings: { hiddenPeople: ['pm-1', 'dev-1'] }, version: 1 },
      { settings: { hiddenPeople: ['dev-1'] }, version: 1 },
    ],
  );
});

test('AC3: the people read by an agent as one leaves the projects of its person come without that one', async () => {
  const dana = await madeWorkspace();
  const read = async (): Promise<readonly string[]> => {
    const { people } = PEOPLE.parse(JSON.parse(await toldBy(dana, 'read_people')));
    return people.map(({ id }) => id);
  };
  const before = await read();
  leavingBefore(dana, 'last');
  assert.deepEqual([before, await read()], [['dev-1', 'pm-1'], ['dev-1']]);
});

test('AC3: a search for the tasks of one who leaves the projects of the agent’s person finds none, and knows nobody called so', async () => {
  const dana = await madeWorkspace();
  const read = async (): Promise<unknown> => JSON.parse(await toldBy(dana, 'find_tasks', { people: ['pm-1'] }));
  const before = await read();
  leavingBefore(dana, 'last');
  assert.deepEqual(
    [before, await read()],
    [
      {
        total: 1,
        tasks: [{ key: 'PIER-1', title: 'Mooring', status: 'To Do', type: 'task', assigneeName: 'Pat Manager' }],
      },
      {
        total: 0,
        unknown: ['No person «pm-1» among those that may be seen'],
        nothing: 'Nothing is found: no task that may be seen fits all that is asked',
        tasks: [],
      },
    ],
  );
});

test('AC2: of the shared settings sent, an entry of one who left the projects of their maker meanwhile is not kept', async () => {
  const hidden = { settings: { hiddenPeople: ['pm-1', 'dev-1'] }, version: null };
  const keptBy = async (dana: DanaServed): Promise<unknown> => {
    await pageAnswer(dana, ['/api/settings', hidden, 'PUT']);
    return (await dana.kept.settings.read())?.settings;
  };
  const [stays, leaves] = [await madeWorkspace(), await madeWorkspace()];
  leavingBefore(leaves, 'last');
  assert.deepEqual(
    [await keptBy(stays), await keptBy(leaves)],
    [{ hiddenPeople: ['pm-1', 'dev-1'] }, { hiddenPeople: ['dev-1'] }],
  );
});
