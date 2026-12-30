// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a workspace's parts are built from: the calendar's consent file, the calendar chosen, a task's address, the
 * tracker's name.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import type { Workspace } from '../../src/domain/workspace.ts';
import { accountOf, type Env } from '../../src/environment.ts';
import { GoogleCalendar } from '../../src/infrastructure/calendar/google.ts';
import { IcsCalendar } from '../../src/infrastructure/calendar/ics.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { DemoTracker } from '../../src/infrastructure/demo/tracker.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import {
  atlassian,
  browseBase,
  calendarConsent,
  partsFor,
  timeOffCalendar,
  tokenFile,
  trackerOf,
} from '../../src/parts.ts';
import { makeEmail } from '../factories.ts';
import { makeConnected, MemoryAccounts } from '../connecting.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { folder, KeptReports } from '../serving.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { FIXTURES } from '../support.ts';
import { makeKey, makeWorkspaceEnv, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** The copy's first workspace, with the team's calendar connected by Dana's account. */
function makeConnectedWorkspace(): Workspace {
  return makeKeptWorkspace({
    settings: makeWorkspaceSettings({ timeOff: { calendarId: '', connected: makeConnected() } }),
    secrets: makeWorkspaceSecrets({ timeOffAddress: '', calendarKey: 'key-1' }),
  });
}

/** The lists of a workspace that keeps no status and no type, as the database answers them: always in one row. */
const NO_LISTS = [{ statuses: [], types: [] }];

/** What the parts of this workspace, built over this environment, let calendars in with, and which it opened by a plan. */
async function calendarsWith(env: Env): Promise<{ readonly isLetIn: boolean; readonly opened: readonly unknown[] }> {
  const [accounts, root] = [new MemoryAccounts(), folder()];
  const { db } = scriptedDatabase((text) => (text.includes('AS statuses') ? NO_LISTS : []));
  const parts = await partsFor(
    {
      ...{ env, db, store: new DbWorkspaces(db, new Sealer(makeKey())), folders: new WorkspaceFolders(root) },
      ...{ accounts: () => accounts, reporter: new KeptReports(), isFirst: true },
    },
    makeConnectedWorkspace(),
  );
  await parts.plans.last();
  return { isLetIn: parts.calendars.accounts() === accounts, opened: accounts.opens };
}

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

test("the calendar's consent is kept in the secrets folder unless the environment names another file", () => {
  assert.deepEqual(
    [tokenFile({}), tokenFile({ GOOGLE_CALENDAR_TOKEN_FILE: '/kept/token.json' })],
    ['/secrets/google-calendar-token.json', '/kept/token.json'],
  );
});

test('consent saved with no calendar named reads the iCal address, and a calendar named without consent reads none', () => {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{}');
  const ics = timeOffCalendar({ TIME_OFF_ICS_URL: 'https://calendar.acme.example/off.ics' }, 'Europe/Kyiv', token);
  const none = timeOffCalendar({ TIME_OFF_CALENDAR_ID: 'team' }, 'Europe/Kyiv', join(folder(), 'none.json'));
  assert.deepEqual([ics instanceof IcsCalendar, none], [true, null]);
});

test("only the copy's first workspace reads a calendar through the copy's consent; one beside it reads none with it", () => {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{"refresh_token": "r", "client_id": "c", "client_secret": "s", "type": "authorized_user"}');
  const env = { GOOGLE_CALENDAR_TOKEN_FILE: token, TIME_OFF_CALENDAR_ID: makeEmail('omar') };
  const first = timeOffCalendar(env, 'Europe/Kyiv', calendarConsent(env, true));
  const beside = timeOffCalendar(env, 'Europe/Kyiv', calendarConsent(env, false));
  assert.deepEqual([first instanceof GoogleCalendar, beside], [true, null]);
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
    const [tasks, priorities] = atlassian(env, 'UTC', { folder: folder(), shape: USUAL_SHAPE });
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
  const [cacheOnly] = atlassian({}, 'UTC', { folder: folder(), shape: USUAL_SHAPE });
  const [mirrored] = atlassian(makeWorkspaceEnv(), 'UTC', { folder: folder(), shape: USUAL_SHAPE });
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
