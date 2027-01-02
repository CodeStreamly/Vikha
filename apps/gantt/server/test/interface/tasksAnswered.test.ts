// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the save of a task, or of a list tasks stand in, is answered with is read by the place its person holds once the
 * plan has come for the answer, whole or in short, whether the save was kept or refused for what changed since.
 *
 * @remarks
 * A task is called otherwise than the page read it, or a step of the plan's line stands right behind the save
 * (`test/waitingSaves.ts`).
 */
import assert from 'node:assert/strict';
import type { TaskChanging } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import type { PlanService } from '../../src/application/refresh.ts';
import type { Services } from '../../src/interface/services.ts';
import { posted, read } from '../authorizing.ts';
import { inShort, plannedWorks, type Prepared } from '../changingWorks.ts';
import { fromDana } from '../grantPeople.ts';
import { danaWith, EVERYTHING, type DanaServed } from '../oneRight.ts';
import { makeAdding, makeAsked, makeMaker } from '../ownProjects.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { rankingWorks } from '../rankingWorks.ts';
import { taskAskerBy } from '../savers.ts';
import { AGREED } from '../taskingAgent.ts';
import { answeredBehind, askedByAgent, askedOnPage, onPage, type Meanwhile, type Outcome } from '../waitingSaves.ts';
import { callerOf } from '../workingAgent.ts';

/** A change of a task by one who read it when it was called otherwise. */
const STALE: Pick<Prepared, 'page'> = {
  page: ['/api/tasks/HARB-2', makeTaskChanging({ title: 'Basket' }, { title: 'Pay' })],
};

/** The changes of the tasks and of what a project works with, each answered with the task or the project. */
const TASKS = [
  ...plannedWorks().filter(([name]) => name.startsWith('a task')),
  ...rankingWorks().filter(([name]) => name.startsWith('the day') || name.startsWith('a project')),
];

/** The changes of a task an agent is told of in short. */
const SHORT = inShort(TASKS);

/** The changes an agent is answered with what it reads of the plan after them. */
const TOOLS = [
  ...plannedWorks().filter(([name]) => name.startsWith('a task') || name.startsWith('a status')),
  ...rankingWorks(),
  ...SHORT,
];

/** What the page tells one who is not in the workspace. */
const NOT_IN: Outcome[0] = [403, 'You are not in this workspace'];

/** What an agent is told once its person is not in the workspace. */
const LEFT =
  'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again';

/** Nadia takes Dana out of the workspace. */
const takenOut: Meanwhile = ({ setDana }) => setDana({ state: 'left' });

/** Dana is left the website's project alone. */
const elsewhere: Meanwhile = ({ setDana }) => setDana({ role: 'manager', access: { projects: ['acmewebsite'] } });

/** Nothing happens. */
const nothing: Meanwhile = () => undefined;

test('AC3: a change of a task that changed since, by one taken out at any of its waits, is told so and no more', async () => {
  assert.deepEqual(await onPage(STALE, takenOut), [[NOT_IN, false]]);
});

test('AC3: a change of a task that changed since is answered by what its person sees once the plan has come', async () => {
  const changed =
    'What you may do in this workspace changed since you opened it. Look at it again, then make your change.';
  assert.deepEqual(await onPage(STALE, elsewhere), [
    [[403, changed], false],
    [[404, 'no task or project HARB-2 on the chart'], false],
  ]);
});

test('AC4: a change of a task that changed since is refused as such when nothing else changed meanwhile', async () => {
  const why = 'This task changed since you opened it. Look at it again, then make your change.';
  assert.deepEqual(await onPage(STALE, nothing), [[[409, why], false]]);
});

test.each(TASKS)(
  'AC3: %s, its person taken out right after, is kept, and they are told that they are out',
  async (_name, work) => {
    assert.deepEqual(await answeredBehind(askedOnPage(work), takenOut), [NOT_IN, true]);
  },
);

test.each(TOOLS)(
  'AC3: %s by an agent, its person taken out right after, is kept, and it is told so',
  async (_name, work) => {
    assert.deepEqual(await answeredBehind(askedByAgent(work), takenOut), [LEFT, true]);
  },
);

test('AC3: a task made, its project seen no more by its person right after, is kept, and told as one there is none of', async () => {
  const [making] = TASKS.map(([, work]) => work);
  assert.ok(making !== undefined);
  assert.deepEqual(
    [await answeredBehind(askedOnPage(making), elsewhere), await answeredBehind(askedByAgent(making), elsewhere)],
    [
      [[404, 'no task or project HARB-3 on the chart'], true],
      ['No task or project «HARB-3» among those that may be seen', true],
    ],
  );
});

test('AC3: a link made, a task of it seen no more by its person right after, is kept, and told as one there is none of', async () => {
  const [making] = plannedWorks().flatMap(([name, work]) => (name === 'a link made' ? [work] : []));
  assert.ok(making !== undefined);
  assert.deepEqual(
    [await answeredBehind(askedOnPage(making), elsewhere), await answeredBehind(askedOnPage(making), takenOut)],
    [
      [[404, 'no link link-1 on the chart'], true],
      [NOT_IN, true],
    ],
  );
});

test.each(SHORT)(
  'AC3: %s its project seen no more by its person right after, is kept, and told as one there is none of',
  async (_name, work) => {
    const [answer, isKept] = await answeredBehind(askedByAgent(work), elsewhere);
    assert.deepEqual(
      [String(answer).replace(/HARB-[23]/u, 'KEY'), isKept],
      ['No task or project «KEY» among those that may be seen', true],
    );
  },
);

/** «Mooring» made in «Pier». */
async function withPier({ projects, tasks }: Services): Promise<void> {
  await projects.add(makeMaker(), makeAsked({ name: 'Pier' }), makeAdding());
  await tasks.add(taskAskerBy('dev-1'), makeTaskAdding({ project: 'pier', title: 'Mooring' }));
}

/** What an agent is told in short of this change, «Mooring» made before it and this happening right behind its save. */
async function toldInShort(change: object, meanwhile: Meanwhile): Promise<unknown> {
  const ask = async (dana: DanaServed): Promise<string> =>
    JSON.stringify((await callerOf(dana)('change_task', { ...change, answer: 'short', ...AGREED }))[1]);
  const [answer] = await answeredBehind({ before: withPier, ask }, meanwhile);
  return JSON.parse(String(answer));
}

test('AC3: a link told in short names of its tasks only what its person sees once the plan has come', async () => {
  const harborAlone: Meanwhile = ({ setDana }) => setDana({ role: 'manager', access: { projects: ['harbor'] } });
  const add = [{ kind: 'startAfterEnd', from: 'PIER-1', to: 'self' }];
  const change = { task: 'HARB-2', title: 'Pay', links: { add } };
  const told = (waiting: string): object => ({
    task: { key: 'HARB-2', title: 'Pay', status: 'To Do', changed: { title: 'Pay' } },
    linked: { made: [{ id: 'link-1', link: `${waiting} waits for the end of HARB-2` }], removed: [] },
  });
  const answers = [await toldInShort(change, nothing), await toldInShort(change, harborAlone)];
  assert.deepEqual(answers, [told('PIER-1'), told('a task closed to you')]);
});

test('AC3: a milestone changed is told in short without the fields its person is sent no more, as if none were said', async () => {
  const ownAlone: Meanwhile = ({ members }) => {
    const can = { tasks: { do: ['see', 'change'], whose: 'own' } } as const;
    members.held.splice(0, members.held.length, { id: 'member', name: null, can });
  };
  const [sent, more] = [
    { due: '2027-03-01', status: 'Blocked' },
    { owner: 'pm-1', blockedNote: 'Bank' },
  ];
  const change = { task: 'HARB-1', ...sent, ...more, description: 'One card' };
  const now = { key: 'HARB-1', title: 'Launch', status: 'Blocked' };
  const whole = { ...sent, ...more, description: 'changed', blockedSince: '2026-12-03' };
  assert.deepEqual(
    [await toldInShort(change, nothing), await toldInShort(change, ownAlone)],
    [{ task: { ...now, changed: whole, byVikha: ['blockedSince'] } }, { task: { ...now, changed: sent } }],
  );
});

test.each(TOOLS)('AC4: %s is answered as ever when nothing changed behind it', async (_name, work) => {
  assert.deepEqual(
    [await answeredBehind(askedOnPage(work), nothing), await answeredBehind(askedByAgent(work), nothing)],
    [
      ['done', true],
      ['done', true],
    ],
  );
});

/** What is told of a task: its key and its title. */
const TOLD = z.object({ task: z.object({ key: z.string(), title: z.string() }) });

/** «Basket» made in «Harbor», on the page, by an agent and by one that asks for the short answer, each as it is answered. */
const MAKING: readonly ((dana: DanaServed) => Promise<unknown>)[] = [
  async ({ fetch }) =>
    (await read(await fetch(fromDana(posted('/api/tasks', makeTaskAdding({ title: 'Basket' }))))))[1],
  ...['whole', 'short'].map(
    (answer) => async (dana: DanaServed) =>
      (await callerOf(dana)('create_task', { project: 'harbor', title: 'Basket', answer, ...AGREED }))[1],
  ),
];

/** What each door is told of the task made that somebody changes so, «Pier» made before, right before it is answered. */
function toldOnceChanged(change: TaskChanging): Promise<readonly unknown[]> {
  return Promise.all(
    MAKING.map(async (make) => {
      const dana = await danaWith(EVERYTHING);
      const { plan, projects, tasks } = dana.kept;
      await projects.add(makeMaker(), makeAsked({ name: 'Pier' }), makeAdding());
      const rebuiltAfter = plan.rebuiltAfter.bind(plan);
      const first: PlanService['rebuiltAfter'] = async (...asked) => {
        Object.assign(plan, { rebuiltAfter });
        const saved = await rebuiltAfter(...asked);
        await tasks.change(taskAskerBy('dev-1'), 'HARB-3', change);
        return saved;
      };
      Object.assign(plan, { rebuiltAfter: first });
      const answer = await make(dana);
      return TOLD.safeParse(answer).data?.task ?? answer;
    }),
  );
}

test.each([
  ['called otherwise', makeTaskChanging({ title: 'Basket' }, { title: 'Pay' }), { key: 'HARB-3', title: 'Pay' }],
  [
    'sent to another project',
    makeTaskChanging({ project: 'harbor' }, { project: 'pier' }),
    { key: 'PIER-1', title: 'Basket' },
  ],
])('a task just made, and %s by somebody before it is answered, is told as it is by then', async (_, change, now) => {
  assert.deepEqual(await toldOnceChanged(change), [now, now, now]);
});
