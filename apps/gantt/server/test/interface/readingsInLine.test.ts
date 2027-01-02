// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan is read by the place its person holds once it has come, on the page and through an agent, whatever part of it
 * is read and whichever wait on its way was behind a pull or a save (`test/waitingSaves.ts`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { Services } from '../../src/interface/services.ts';
import { eventsClient } from '../asking.ts';
import { toCopy } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { startNow } from '../following.ts';
import { fromDana, toldBy } from '../grantPeople.ts';
import { danaWith, EVERYTHING, toolAnswer, type Answered, type DanaServed, type Work } from '../oneRight.ts';
import { makePicture } from '../profiles.ts';
import { outcomes, type Meanwhile } from '../waitingSaves.ts';

/** Nadia takes Dana out of the workspace. */
const takenOut: Meanwhile = ({ setDana }) => setDana({ state: 'left' });

/** Nothing happens. */
const nothing: Meanwhile = () => undefined;

/** The pages that read the plan, or what goes by it. */
const PAGES = ['/api/plan', '/api/export', '/api/export?project=harbor', '/api/settings', '/api/people/dev-1/picture'];

/** The tools that read the plan, or what goes by it. */
const TOOLS: readonly Work['tool'][] = [
  ['read_plan', {}],
  ['read_plan', { projects: ['harbor'] }],
  ['read_people', {}],
  ['read_payments', {}],
  ['read_costs', {}],
  ['read_task', { task: 'HARB-2' }],
  ['read_task', { task: 'HARB-2', parts: ['comments'] }],
  ['find_tasks', {}],
  ['find_tasks', { words: 'checkout', projects: ['harbor'] }],
  ['read_statuses_and_types', {}],
  ['read_tasks_having', { list: 'statuses', entry: 'todo' }],
  ['read_tasks_having', { list: 'types', entry: 'task' }],
  ['read_tasks_having', { list: 'priorities', entry: 'normal' }],
  ['read_tasks_having', { list: 'priorities', entry: 'normal', project: 'harbor' }],
];

/** The settings everybody shares kept, and Dana's photo. */
async function before({ settings, profiles }: Services): Promise<void> {
  await settings.keep(JSON.stringify({ blockedLimit: 5 }), null);
  await profiles.keep(makeEmail(), { picture: makePicture() });
}

/** What Dana is answered at this path: `done`, or the status and the whole body. */
async function pageRead(dana: DanaServed, path: string): Promise<Answered> {
  const answer = await dana.fetch(fromDana(toCopy(path)));
  return answer.status === 200 ? 'done' : [answer.status, await answer.text()];
}

/** What Dana's client is answered that asks where the receipts stand now. */
const followed = async ({ fetch }: DanaServed): Promise<Answered> =>
  startNow(await eventsClient(fetch, 'secret-2'), 'payment.received').then(() => 'done', String);

/** What comes of each page read, with this happening at each of its waits. */
const onPage = (path: string, meanwhile: Meanwhile): ReturnType<typeof outcomes> =>
  outcomes({ before, ask: (dana) => pageRead(dana, path) }, meanwhile);

/** What comes of each tool, with this happening at each of its waits. */
const byAgent = (tool: Work['tool'], meanwhile: Meanwhile): ReturnType<typeof outcomes> =>
  outcomes({ before, ask: (dana) => toolAnswer(dana, { tool }) }, meanwhile);

test.each(PAGES)('AC3: %s opened by one taken out while it waited tells them so and no more', async (path) => {
  const error = 'You are not in this workspace';
  assert.deepEqual(await onPage(path, takenOut), [[[403, JSON.stringify({ error })], false]]);
});

test.each(TOOLS)('AC3: %s %j for one taken out while it waited tells the client so and no more', async (...tool) => {
  const why =
    'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again';
  assert.deepEqual(await byAgent(tool, takenOut), [[why, false]]);
});

test('AC3: a client that follows the plan of one taken out while it waited is told that it follows no more', async () => {
  const why =
    'ProtocolError: This client may no longer follow the plan: its grant was revoked, its token expired, or the person who allowed it left';
  assert.deepEqual(await outcomes({ ask: followed }, takenOut), [[why, false]]);
});

test.each(PAGES)('AC4: %s that waited is answered when nothing changed meanwhile', async (path) => {
  assert.deepEqual(await onPage(path, nothing), [['done', false]]);
});

test.each(TOOLS)('AC4: %s %j that waited is answered when nothing changed meanwhile', async (...tool) => {
  assert.deepEqual(await byAgent(tool, nothing), [['done', false]]);
});

test('AC4: a client that follows the plan follows it on when nothing changed while it waited', async () => {
  assert.deepEqual(await outcomes({ ask: followed }, nothing), [['done', false]]);
});

/** The ids of the projects a plan answered holds. */
function projectsIn(text: string): string {
  const { plan } = z
    .object({ plan: z.object({ projects: z.array(z.object({ id: z.string() })) }) })
    .parse(JSON.parse(text));
  return plan.projects.map(({ id }) => id).join();
}

/** Dana is left «Harbor» alone. */
const limited: Meanwhile = ({ setDana }) => setDana({ role: 'manager', access: { projects: ['harbor'] } });

/** The tasks a search tells of, by how many it found and their keys. */
const FOUND = z.object({ total: z.number(), tasks: z.array(z.object({ key: z.string() })) });

test('AC3: one given one project alone while a search waited is told of the tasks of that project alone', async () => {
  const found = async (dana: DanaServed): Promise<string> => {
    const { total, tasks } = FOUND.parse(JSON.parse(await toldBy(dana, 'find_tasks')));
    return [total, ...tasks.map(({ key }) => key)].join();
  };
  assert.deepEqual(await outcomes({ ask: found }, limited), [['2,HARB-1,HARB-2', false]]);
});

test('AC3: one given one project alone while the plan waited is sent that project alone', async () => {
  const opened = async (dana: DanaServed): Promise<string> =>
    projectsIn(await (await dana.fetch(fromDana(toCopy('/api/plan')))).text());
  const told = async (dana: DanaServed): Promise<string> => projectsIn(await toldBy(dana, 'read_plan'));
  assert.deepEqual(
    [await outcomes({ ask: opened }, limited), await outcomes({ ask: told }, limited)],
    [[['harbor', false]], [['harbor', false]]],
  );
});

test('a plan opened while nothing else runs reads the place and the roles of its person once', async () => {
  const dana = await danaWith(EVERYTHING);
  const { members } = dana;
  const [kept, roles, reads] = [
    members.kept.bind(members),
    members.roles.kept.bind(members.roles),
    { places: 0, roles: 0 },
  ];
  members.kept = (workspace) => {
    reads.places += 1;
    return kept(workspace);
  };
  Object.assign(members.roles, {
    kept: (workspace: string) => {
      reads.roles += 1;
      return roles(workspace);
    },
  });
  assert.equal(await pageRead(dana, '/api/plan'), 'done');
  assert.deepEqual(reads, { places: 1, roles: 1 });
});
