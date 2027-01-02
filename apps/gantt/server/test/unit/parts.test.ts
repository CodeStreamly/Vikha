// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a workspace's parts are built from: the team file, the tracker's pulls, the official rates, a task's address, the
 * tracker's name.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { TrackerSettings } from '../../src/domain/workspace.ts';
import { accountOf, browseBase, trackerOf, type Env } from '../../src/environment.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { DemoTracker } from '../../src/infrastructure/demo/tracker.ts';
import { heldStoresOver } from '../../src/infrastructure/database/heldStores.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import { atlassian, partsFor } from '../../src/parts.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { ratesOver } from '../rates.ts';
import { folder, KeptReports } from '../serving.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { FIXTURES } from '../support.ts';
import { makeKey, makeTeamToml, makeWorkspaceEnv, makeWorkspaceSettings } from '../workspaces.ts';

/** The lists of a workspace that keeps none of its own, as the database answers them: always in one row. */
const NO_LISTS = [{ statuses: [], types: [], priorities: [], choices: [] }];

/** What the parts of a copy's first workspace are built over: this database, this environment. */
function makeGround(db: ReturnType<typeof scriptedDatabase>['db'], env: Env): Parameters<typeof partsFor>[0] {
  return {
    ...{ env, db, store: new DbWorkspaces(db, new Sealer(makeKey())), folders: new WorkspaceFolders(folder()) },
    ...{ rates: ratesOver(), reporter: new KeptReports(), isFirst: true },
    ...{ filed: { text: null }, storesOf: heldStoresOver(db).of },
  };
}

test("the team file a server kept once is not kept again over another server's file: the two never write in turn", async () => {
  const { db, asked } = scriptedDatabase((text) => (text.includes('AS statuses') ? NO_LISTS : []));
  const ground = makeGround(db, { TEAM_FILE: `${FIXTURES}config.toml` });
  const others = makeKeptWorkspace({ settings: makeWorkspaceSettings({ team: makeTeamToml() }) });
  const kept = await partsFor(ground, others);
  const again = await partsFor(ground, others);
  const writes = asked.filter(({ text }) => text.startsWith('UPDATE workspaces')).length;
  assert.deepEqual([writes, (await again.team.read()).members], [1, (await kept.team.read()).members]);
});

/** The parts of a workspace whose tracker is at an address nothing is asked at, made twice, and what the database was asked. */
async function trackedTwice(kept: TrackerSettings) {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('FOR SHARE')) return [{ tracker: kept }];
    return text.includes('AS statuses') ? NO_LISTS : [];
  });
  const ground = makeGround(db, { TEAM_FILE: `${FIXTURES}config.toml` });
  const { tracker } = makeWorkspaceSettings();
  const workspace = makeKeptWorkspace({
    settings: makeWorkspaceSettings({ tracker: { ...tracker, site: 'https://127.0.0.1' } }),
  });
  const parts = [await partsFor(ground, workspace), await partsFor(ground, workspace)] as const;
  return { parts, times: (words: string) => asked.filter(({ text }) => text.includes(words)).length };
}

test('the parts of a workspace made again ask nothing about the tasks the ones before just asked about', async () => {
  const { parts, times } = await trackedTwice(makeWorkspaceSettings().tracker);
  await parts[0].plans.pulledAt();
  await parts[1].plans.pulledAt();
  assert.equal(times('from "tracker_pulls"'), 1);
});

test('why a pull failed is kept while the settings say what they did when the parts were made, and not after', async () => {
  const { tracker } = makeWorkspaceSettings();
  const [same, moved] = [await trackedTwice({ ...tracker, site: 'https://127.0.0.1' }), await trackedTwice(tracker)];
  await assert.rejects(same.parts[0].plans.refresh());
  await assert.rejects(moved.parts[0].plans.refresh());
  assert.deepEqual([same.times('into "tracker_pulls"'), moved.times('into "tracker_pulls"')], [1, 0]);
});

/** The parts of a demo's workspace whose last change is the one said, and how often the database was asked such a text. */
async function demoAt(said: { change: number }) {
  const settings = makeWorkspaceSettings({ origin: 'demo', team: makeTeamToml() });
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('from "workspace_changes"')) return [{ last: said.change }];
    if (text.includes('from "workspaces"')) return [{ version: '(0,1) 700', team: settings.team }];
    return text.includes('AS statuses') ? NO_LISTS : [];
  });
  const { plans } = await partsFor(makeGround(db, {}), makeKeptWorkspace({ settings }));
  return { plans, times: (words: string) => asked.filter(({ text }) => text.includes(words)).length };
}

test('AC1 AC2: a plan is drawn again when the last change is another one, and read as drawn while it is the same', async () => {
  const said = { change: 1 };
  const { plans, times } = await demoAt(said);
  await plans.last();
  await plans.last();
  const same = times('FROM "tasks"');
  said.change = 2;
  await plans.last();
  assert.deepEqual([same, times('FROM "tasks"')], [1, 2]);
});

test('AC2: a refresh tells the open pages and gives no number, so no other server draws its plan again for it', async () => {
  const { plans, times } = await demoAt({ change: 1 });
  await plans.refresh();
  assert.deepEqual([times('pg_notify'), times('INTO workspace_changes')], [1, 0]);
});

test('AC1: a plan of the workspace is offered the official rates', async () => {
  const { db } = scriptedDatabase((text) => (text.includes('AS statuses') ? NO_LISTS : []));
  const { plans } = await partsFor(makeGround(db, { TEAM_FILE: `${FIXTURES}config.toml` }), makeKeptWorkspace());
  const { finance } = (await plans.last()).plan;
  assert.deepEqual([finance?.rates, finance?.offered], [{ USD: 1 }, { EUR: 1.15, PLN: 0.25, UAH: 0.0238095238 }]);
});

test("a task opens at its site's browse address once the tracker's account is set, and nowhere before, a site named or not", () => {
  const envs = [makeWorkspaceEnv(), makeWorkspaceEnv({ ATLASSIAN_API_TOKEN: '' }), {}];
  assert.deepEqual(
    envs.map((env) => browseBase(accountOf(env))),
    ['https://acme.example/browse/', '', ''],
  );
});

test('AC4: an account with no project chosen yet is a tracker connected: it is pulled, brings nothing and names no tracker', async () => {
  const pulled = async (over: Env): Promise<string> => {
    const env = makeWorkspaceEnv({ JIRA_PROJECT: '', ...over });
    const [tasks, priorities] = atlassian(env, 'UTC', { folder: folder(), lasting: null, shape: USUAL_SHAPE });
    const answer = await tasks.pull().then(() => 'pulled', String);
    return [answer, await tasks.tasks(), await tasks.pullState(), priorities, trackerOf(env, tasks)].map(String).join();
  };
  const none = 'Error: No tracker account: set its site, email and token in the workspace settings';
  assert.deepEqual(
    await Promise.all(
      [{}, { ATLASSIAN_SITE: '' }, { ATLASSIAN_EMAIL: '' }, { ATLASSIAN_API_TOKEN: '' }].map((over) => pulled(over)),
    ),
    ['pulled,,null,null,null', `${none},,null,null,null`, `${none},,null,null,null`, `${none},,null,null,null`],
  );
});

test('a tracker is named when its account is set or the demo stands in for it, and none is named without either', () => {
  const clock = { today: () => '2026-12-18', minute: () => '2026-12-18T09:30' };
  const [cacheOnly] = atlassian({}, 'UTC', { folder: folder(), lasting: null, shape: USUAL_SHAPE });
  const [mirrored] = atlassian(makeWorkspaceEnv(), 'UTC', { folder: folder(), lasting: null, shape: USUAL_SHAPE });
  assert.deepEqual(
    [
      trackerOf(makeWorkspaceEnv(), mirrored),
      trackerOf({}, new DemoTracker(clock)),
      trackerOf({}, cacheOnly),
      trackerOf(makeWorkspaceEnv({ JIRA_PROJECT: '' }), cacheOnly),
    ],
    ['Jira', 'Jira', null, null],
  );
});
