// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a workspace's parts are built from: the calendar's consent file, the calendar chosen, the official rates, a task's
 * address, the tracker's name.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import type { TrackerSettings, Workspace } from '../../src/domain/workspace.ts';
import { accountOf, browseBase, trackerOf, type Env } from '../../src/environment.ts';
import { GoogleCalendar } from '../../src/infrastructure/calendar/google.ts';
import { IcsCalendar } from '../../src/infrastructure/calendar/ics.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { DemoTracker } from '../../src/infrastructure/demo/tracker.ts';
import { heldStoresOver } from '../../src/infrastructure/database/heldStores.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import { atlassian, partsFor, timeOffCalendar } from '../../src/parts.ts';
import { makeEmail } from '../factories.ts';
import { makeConnected, MemoryAccounts } from '../connecting.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { ratesOver } from '../rates.ts';
import { folder, KeptReports } from '../serving.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { FIXTURES } from '../support.ts';
import { makeKey, makeTeamToml, makeWorkspaceEnv, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** The copy's first workspace, with the team's calendar connected by Dana's account. */
function makeConnectedWorkspace(): Workspace {
  return makeKeptWorkspace({
    settings: makeWorkspaceSettings({ timeOff: { calendarId: '', connected: makeConnected() } }),
    secrets: makeWorkspaceSecrets({ timeOffAddress: '', calendarKey: 'key-1' }),
  });
}

/** The lists of a workspace that keeps none of its own, as the database answers them: always in one row. */
const NO_LISTS = [{ statuses: [], types: [], priorities: [], choices: [] }];

/** What the parts of a copy's first workspace are built over: this database, this environment, these calendar accounts. */
function makeGround(
  db: ReturnType<typeof scriptedDatabase>['db'],
  env: Env,
  accounts: MemoryAccounts | null = null,
): Parameters<typeof partsFor>[0] {
  return {
    ...{ env, db, store: new DbWorkspaces(db, new Sealer(makeKey())), folders: new WorkspaceFolders(folder()) },
    ...{ accounts: () => accounts, rates: ratesOver(), reporter: new KeptReports(), isFirst: true },
    ...{ filed: { text: null }, storesOf: heldStoresOver(db).of },
  };
}

/** The parts of the workspace over this environment and these calendar accounts, its database empty. */
function partsOver(env: Env, accounts = new MemoryAccounts()): ReturnType<typeof partsFor> {
  const { db } = scriptedDatabase((text) => (text.includes('AS statuses') ? NO_LISTS : []));
  return partsFor(makeGround(db, env, accounts), makeConnectedWorkspace());
}

/** What the parts of this workspace, built over this environment, let calendars in with, and which it opened by a plan. */
async function calendarsWith(env: Env): Promise<{ readonly isLetIn: boolean; readonly opened: readonly unknown[] }> {
  const accounts = new MemoryAccounts();
  const parts = await partsOver(env, accounts);
  await parts.plans.last();
  return { isLetIn: parts.calendars.accounts() === accounts, opened: accounts.opens };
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

test('the calendar an account connected is read, and accounts are let in, unless the environment sets a calendar', async () => {
  const team = { TEAM_FILE: `${FIXTURES}config.toml` };
  const [kept, set] = [await calendarsWith(team), await calendarsWith({ ...team, TIME_OFF_CALENDAR_ID: 'team' })];
  assert.deepEqual(
    [kept, set],
    [
      { isLetIn: true, opened: [['key-1', 'team-calendar', 'Europe/Kyiv']] },
      { isLetIn: false, opened: [] },
    ],
  );
});

test('AC1: a plan of the workspace is offered the official rates', async () => {
  const { plans } = await partsOver({ TEAM_FILE: `${FIXTURES}config.toml` });
  const { finance } = (await plans.last()).plan;
  assert.deepEqual([finance?.rates, finance?.offered], [{ USD: 1 }, { EUR: 1.15, PLN: 0.25, UAH: 0.0238095238 }]);
});

test('consent saved with no calendar named reads the iCal address, and a calendar named without consent reads none', () => {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{}');
  const ics = timeOffCalendar({ TIME_OFF_ICS_URL: 'https://calendar.acme.example/off.ics' }, 'Europe/Kyiv', token);
  const none = timeOffCalendar({ TIME_OFF_CALENDAR_ID: 'team' }, 'Europe/Kyiv', join(folder(), 'none.json'));
  assert.deepEqual([ics instanceof IcsCalendar, none], [true, null]);
});

test('a calendar named with a consent saved is read by it, and by no consent when none is given', () => {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{"refresh_token": "r", "client_id": "c", "client_secret": "s", "type": "authorized_user"}');
  const env = { TIME_OFF_CALENDAR_ID: makeEmail('omar') };
  const [read, unread] = [timeOffCalendar(env, 'Europe/Kyiv', token), timeOffCalendar(env, 'Europe/Kyiv', null)];
  assert.deepEqual([read instanceof GoogleCalendar, unread], [true, null]);
});

/** The parts of a workspace somebody made, the copy's first now, over a consent nobody can read and these rows of the mark. */
function partsOfMade(marks: UnknownRow[]): ReturnType<typeof partsFor> {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{}');
  const settings = makeWorkspaceSettings({ origin: 'made', team: makeTeamToml() });
  const { db } = scriptedDatabase((text) => {
    if (text.includes('copy_marks')) return marks;
    return text.includes('from "workspaces"') ? [{ version: '(0,1) 700', team: settings.team }] : NO_LISTS;
  });
  return partsFor(makeGround(db, { GOOGLE_CALENDAR_TOKEN_FILE: token }), makeKeptWorkspace({ settings }));
}

test("a made workspace opens the copy's consent when it is the first the copy ever held, and not when one was before it", async () => {
  await assert.rejects(partsOfMade([{ id: 'workspace-1' }]), { message: /refresh_token/u });
  await assert.doesNotReject(partsOfMade([]));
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
