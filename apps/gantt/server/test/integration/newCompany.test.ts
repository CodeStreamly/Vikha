// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A company that has nothing yet, on a real PostgreSQL: its first project and tasks are kept, and every route the page
 * asks and every tool an agent calls answers there, once more when no status and no type it started with is left.
 *
 * @remarks
 * The copy was set up by nobody; one person entered by name makes an empty workspace, with no tracker and no payment.
 * The releases are never asked: their sender refuses, as with no network; pg_dump is the tests' own.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { USUAL_WORK, type WorkAsked, type WorkLists } from '@vikha/domain';
import { test, vi } from 'vitest';
import { z } from 'zod';
import { keyDigest } from '../../src/interface/agentKey.ts';
import { makeApp } from '../../src/interface/http.ts';
import { workspaceStores } from '../../src/infrastructure/database/stores.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { wire } from '../../src/wiring.ts';
import { makeKeySet } from '../agentKeys.ts';
import { CALLED } from '../agent.ts';
import { callWith, posted, toCopy } from '../authorizing.ts';
import { folder, KeptReports } from '../serving.ts';
import { makeAskedWorkspace } from '../switching.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { pgDump } from '../pgDumping.ts';
import {
  makeStatusAdded,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  makeTypeEdited,
  makeTypeRemoved,
  statusCalled,
  typeCalled,
} from '../work.ts';
import { callEveryTool, messageOf, readEverything, writeEverything } from './acmeCalls.ts';
import { ACME_KEY, AcmeBrowser } from './acmeCopy.ts';
import { keepTasks } from './crossedTasks.ts';
import { withDatabase } from './databases.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));
vi.stubEnv('PATH', `${pgDump().folder}:/usr/bin:/bin`);

/** Runs the body with the browser of Dana, whose company «Acme» was made a moment ago on a copy nobody set up. */
async function inNewCompany(body: (browser: AcmeBrowser) => Promise<void>): Promise<void> {
  await withDatabase(async (url) => {
    const root = folder();
    const env = { TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
    const { services, served, db } = await wire(env, new KeptReports());
    const browser = new AcmeBrowser(makeApp(services, { static: root, hosts: new Set() }, served));
    try {
      await browser.send('POST /api/who', posted('/api/who', { name: 'Dana' }));
      await browser.send('POST /api/workspaces', posted('/api/workspaces', makeAskedWorkspace({ name: 'Acme' })));
      const { id } = await db.selectFrom('workspaces').select('id').executeTakeFirstOrThrow();
      await workspaceStores(db, scopeFor(id)).agentKeys.add(keyDigest(ACME_KEY), makeKeySet());
      await body(browser);
    } finally {
      await db.destroy();
    }
  });
}

/** Everything the page and an agent ask of the company, its tasks' own routes left out. */
async function askEverything(browser: AcmeBrowser): Promise<void> {
  await readEverything(browser);
  await callEveryTool(browser);
  await writeEverything(browser);
}

/** The answers whose route failed, by their label: those that ask outside, where nothing answers. */
const failed = ({ answers }: AcmeBrowser): string[] =>
  answers.filter(({ status }) => status >= 500).map(({ label }) => label);

/** The statuses the routes of the plan, the projects and the tasks answered with, each once; not the tracker's, where none is connected. */
const tasksAnswered = ({ answers }: AcmeBrowser): number[] => [
  ...new Set(answers.filter(({ route }) => /tasks|plan|api\/projects$/u.test(route)).map(({ status }) => status)),
];

/** The tasks of the plan as the page draws them: the key, the type and the status with the workspace's words. */
async function drawnIn(browser: AcmeBrowser): Promise<(string | null | undefined)[][]> {
  const word = z.string().nullable().optional();
  const item = z.object({ key: z.string(), ...{ type: word, kindName: word }, ...{ status: word, statusName: word } });
  const read = JSON.parse(await browser.send('GET /api/plan', toCopy('/api/plan'))) as unknown;
  const { items } = z.object({ plan: z.object({ items: z.array(item) }) }).parse(read).plan;
  return items.map(({ key, type, kindName, status, statusName }) => [key, type, kindName, status, statusName]);
}

/** Everything a page asks is answered, but what is read from the internet, which no test reaches. */
async function nothingFails(browser: AcmeBrowser): Promise<void> {
  await askEverything(browser);
  assert.deepEqual([tasksAnswered(browser), failed(browser)], [[200], ['GET /api/rates', 'POST /api/updates/check']]);
}

test('a company with one person and nothing else keeps its first task, and nothing it asks fails', async () => {
  await inNewCompany(async (browser) => {
    await keepTasks(browser, { key: 'HARB-1' });
    assert.deepEqual(await drawnIn(browser), [['HARB-1', 'task', null, 'To Do', null]]);
    await nothingFails(browser);
  });
}, 60_000);

/** The lists once this change of them is asked for as Settings does. */
async function reworked(browser: AcmeBrowser, change: WorkAsked): Promise<WorkLists> {
  const body = await browser.send('POST /api/workspace/work', posted('/api/workspace/work', { change, comment: '' }));
  return (JSON.parse(body) as { readonly work: WorkLists }).work;
}

/** Give the workspace a status and a type of its own for each it started with, then rename and remove those; the lists left. */
async function replaceEverything(browser: AcmeBrowser): Promise<WorkLists> {
  let lists = USUAL_WORK;
  const asked = async (change: WorkAsked): Promise<void> => {
    lists = await reworked(browser, change);
  };
  for (const { id, means } of USUAL_WORK.statuses) {
    await asked(makeStatusAdded({ name: `Our ${id}`, means }));
    await asked(makeStatusEdited(statusCalled(lists, id), { name: `Old ${id}` }));
    await asked(makeStatusRemoved(statusCalled(lists, id), statusCalled(lists, `Our ${id}`).id));
  }
  for (const { id, level } of USUAL_WORK.types) await asked(makeTypeAdded({ name: `Our ${id}`, level }));
  for (const { id } of USUAL_WORK.types) {
    await asked(makeTypeEdited(typeCalled(lists, id), { name: `Old ${id}` }));
    await asked(makeTypeRemoved(typeCalled(lists, id), typeCalled(lists, `Our ${id}`).id));
  }
  return lists;
}

test('a company that renamed and removed every status and type it started with works by its own', async () => {
  await inNewCompany(async (browser) => {
    await keepTasks(browser, { key: 'HARB-1', kind: 'bug' });
    const lists = await replaceEverything(browser);
    const [kind, state] = [typeCalled(lists, 'Our subtask').id, statusCalled(lists, 'Our review').id];
    await browser.send('POST /api/tasks', posted('/api/tasks', makeTaskAdding({ kind, state, parent: 'HARB-1' })));
    assert.deepEqual(await drawnIn(browser), [
      ['HARB-1', 'task', 'Our bug', 'To Do', 'Our todo'],
      ['HARB-2', 'subtask', 'Our subtask', 'In Review', 'Our review'],
    ]);
    await nothingFails(browser);
  });
}, 60_000);

test('#241 AC4: a status with tasks says how many there are, and once told where they go, it goes and they are there', async () => {
  await inNewCompany(async (browser) => {
    await keepTasks(browser, { key: 'HARB-1', state: 'review' });
    const review = statusCalled(USUAL_WORK, 'review');
    const change = makeStatusRemoved(review);
    const refused = await browser.send(
      'POST /api/workspace/work',
      posted('/api/workspace/work', { change, comment: '' }),
    );
    const said = z.object({ field: z.string(), kind: z.string(), tasks: z.number() }).parse(JSON.parse(refused));
    assert.deepEqual([browser.answers.at(-1)?.status, said], [422, { field: 'to', kind: 'tasks', tasks: 1 }]);
    assert.deepEqual(await drawnIn(browser), [['HARB-1', 'task', null, 'In Review', null]]);
    await reworked(browser, makeStatusRemoved(review, 'progress'));
    assert.deepEqual(await drawnIn(browser), [['HARB-1', 'task', null, 'In Progress', null]]);
  });
}, 60_000);

/** How many tasks an agent is told stand in each status that has any, once it removed this one, its tasks sent there. */
async function removedByAgent(browser: AcmeBrowser, status: string, to: string): Promise<[string, number][]> {
  const plan = JSON.parse(await browser.send('GET /api/plan', toCopy('/api/plan'))) as unknown;
  const { people } = z.object({ plan: z.object({ people: z.array(z.object({ id: z.string() })) }) }).parse(plan).plan;
  const asked = { status, to, by: people[0]?.id, comment: 'merged' };
  const body = await browser.send('ALL /mcp', callWith(ACME_KEY, 'remove_status', asked));
  const text = z.object({ result: CALLED }).parse(messageOf(body)).result.content[0]?.text ?? '';
  const counted = z.object({ statuses: z.array(z.object({ id: z.string(), tasks: z.number() })) });
  const { statuses } = counted.parse(JSON.parse(text));
  return statuses.filter(({ tasks }) => tasks > 0).map(({ id, tasks }) => [id, tasks]);
}

test('#241 AC4: an agent that removes a status is told where its tasks stand now', async () => {
  await inNewCompany(async (browser) => {
    await keepTasks(browser, { key: 'HARB-1', state: 'review' });
    assert.deepEqual(await removedByAgent(browser, 'review', 'done'), [['done', 1]]);
    assert.deepEqual(await drawnIn(browser), [['HARB-1', 'task', null, 'Done', null]]);
  });
}, 60_000);
