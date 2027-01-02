// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root and its commands: the server starts migrated over a real database, the payments file is
 * imported once, the calendar is chosen by what is set, and the consent is asked by its command.
 */
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import type * as Undici from 'undici';
import { authorizeCalendar, importPayments, main } from '../../src/commands.ts';
import { GoogleCalendar } from '../../src/infrastructure/calendar/google.ts';
import { IcsCalendar } from '../../src/infrastructure/calendar/ics.ts';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { migrate } from '../../src/infrastructure/database/migrating.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbAgentKeys } from '../../src/infrastructure/database/agentKeys.ts';
import { hasAgentKey } from '../../src/interface/agentKey.ts';
import { ConfluencePriorities } from '../../src/infrastructure/atlassian/confluence.ts';
import { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { atlassian, timeOffCalendar } from '../../src/parts.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { start } from '../../src/wiring.ts';
import { bareAnswer } from '../jiraSite.ts';
import { FakeProcess, folder, KeptReports, servedUntilStopped } from '../serving.ts';
import { makeWorld } from '../factories.ts';
import { FIXTURES } from '../support.ts';
import { COPY_WORKSPACE, othersOn, schedulesIn, withDatabase } from './databases.ts';

/** The tracker's own `fetch` answers from here: the wiring is tested, not the network. */
vi.mock('undici', async (original) => ({
  ...(await original<typeof Undici>()),
  fetch: (url: string) => Promise.resolve(new Response(bareAnswer(url))),
}));

/** The environment every wiring needs besides the database. */
function baseEnv(root: string): Record<string, string> {
  return { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: join(root, 'data'), STATIC_DIR: root, PORT: '0' };
}

/** The database URL without its password, and the password in a file of its own. */
function splitSecret(url: string, root: string): readonly [string, string] {
  const parsed = new URL(url);
  const secret = join(root, 'db_password');
  writeFileSync(secret, `${decodeURIComponent(parsed.password)}\n`);
  parsed.password = '';
  return [parsed.toString(), secret];
}

/** The environment of a start with an account, the database's password in a secret file. */
function makeFullEnv(url: string, root: string): Record<string, string> {
  const [bare, secret] = splitSecret(url, root);
  return {
    ...baseEnv(root),
    ATLASSIAN_EMAIL: 'pm@acme.example',
    ATLASSIAN_API_TOKEN: 'not-a-real-token',
    ATLASSIAN_SITE: 'https://acme.example/',
    JIRA_PROJECT: 'AC',
    PRIORITIES_PAGE_ID: '42',
    DATABASE_URL: bare,
    DATABASE_PASSWORD_FILE: secret,
    VIKHA_BUILD: 'abc1234',
    ALLOWED_HOSTS: ' Vikha.local ,',
    VIKHA_UPDATER_URL: 'http://updater:8090',
    VIKHA_UPDATER_SECRET_FILE: secret,
    VIKHA_AUTO_UPDATE: 'off',
    VIKHA_CHANNEL: 'edge',
  };
}

/** An Atlassian site and project with the email of a Confluence account but no token. */
function makeAccountEnv(): Record<string, string> {
  return { ATLASSIAN_SITE: 'https://acme.example', JIRA_PROJECT: 'AC', CONFLUENCE_EMAIL: 'pm@acme.example' };
}

/** A shared time-off calendar, its consent saved at `token`, and an iCal address beside it. */
function makeCalendarEnv(token: string): Record<string, string> {
  return {
    TIME_OFF_CALENDAR_ID: 'team@group.calendar.google.com',
    GOOGLE_CALENDAR_TOKEN_FILE: token,
    TIME_OFF_ICS_URL: 'https://x/a.ics',
  };
}

test('the server starts migrated, its password read from the secret file, answers its health and syncs the tracker on schedule', async () => {
  await withDatabase(async (url) => {
    const env = makeFullEnv(url, folder());
    writeFileSync(join(env['STATIC_DIR'] ?? '', 'index.html'), 'Acme page');
    const { server, stopped } = await start(env, new KeptReports());
    try {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      const read = async (path: string) => (await fetch(`http://127.0.0.1:${String(port)}${path}`)).text();
      assert.match([await read('/health'), await read('/')].join(' '), /"build":\s?"abc1234".* Acme page$/u);
      const db = connect(url);
      assert.deepEqual([await migrate(db), await schedulesIn(url)], [[], [['tasks-sync', '*/15 * * * *', 'UTC']]]);
      await db.destroy();
    } finally {
      server.closeAllConnections();
      server.close();
      await stopped;
    }
  });
});

test('AC5: the server refuses a night-update switch or an update channel it does not know', async () => {
  await withDatabase(async (url) => {
    const env = makeFullEnv(url, folder());
    const starting = (given: Record<string, string>) => start({ ...env, ...given }, new KeptReports());
    await assert.rejects(
      starting({ VIKHA_AUTO_UPDATE: 'sometimes' }),
      /VIKHA_AUTO_UPDATE is on or off, not sometimes/u,
    );
    await assert.rejects(starting({ VIKHA_CHANNEL: 'nightly' }), /VIKHA_CHANNEL is stable or edge, not nightly/u);
  });
});

test('the server refuses to start without a database', async () => {
  await assert.rejects(start(baseEnv(folder()), new KeptReports()), /DATABASE_URL is not set/u);
});

test('the import command fills the empty database from the payments file', async () => {
  await withDatabase(async (url) => {
    const said: string[] = [];
    const env = { ...baseEnv(folder()), PAYMENTS_FILE: `${FIXTURES}payments.json`, DATABASE_URL: url };
    assert.equal(await importPayments(env, (line) => said.push(line)), 0);
    const db = connect(url);
    const count = (await new DbPayments(db, COPY_WORKSPACE).all()).length;
    await db.destroy();
    assert.equal(count, 4);
    assert.match(said[0] ?? '', /^Imported; \d+ payments on the chart\.$/u);
  });
});

test('the agent-key command says a new key once, and only that key opens the copy from then on', async () => {
  await withDatabase(async (url) => {
    const said: string[] = [];
    const world = makeWorld({
      env: { ...baseEnv(folder()), DATABASE_URL: url },
      say: (line: string) => said.push(line),
      stop: new AbortController().signal,
    });
    assert.equal(await main(['agent-key'], world), 0);
    assert.equal(await main(['agent-key'], world), 0);
    const keys = said.flatMap((line) => /^Agent key: (\S+)$/u.exec(line)?.[1] ?? []);
    const others = await othersOn(url);
    const db = connect(url);
    const opens = [
      await hasAgentKey(`Bearer ${keys[0] ?? ''}`, new DbAgentKeys(db, COPY_WORKSPACE)),
      await hasAgentKey(`Bearer ${keys[1] ?? ''}`, new DbAgentKeys(db, COPY_WORKSPACE)),
    ];
    await db.destroy();
    const told = 'Shown once: connect an agent to /mcp with the header Authorization: Bearer <key>.';
    assert.deepEqual(
      [said.filter((line) => !line.startsWith('Agent key: ')), keys.map((key) => /^[A-Za-z0-9_-]{43}$/u.test(key))],
      [
        [told, told],
        [true, true],
      ],
    );
    assert.deepEqual([opens, others], [[false, true], 0]);
  });
});

test('Jira is mirrored only when the whole account is set', () => {
  const root = folder();
  const account = makeAccountEnv();
  const copy = { folder: join(root, 'jira'), lasting: null, shape: USUAL_SHAPE };
  const [without, none] = atlassian({ ...account, CACHE_DIR: root }, 'Europe/Kyiv', copy);
  const [mirrored, page] = atlassian({ ...account, CONFLUENCE_TOKEN: 't', CACHE_DIR: root }, 'Europe/Kyiv', copy);
  const [, ranked] = atlassian(
    { ...account, CONFLUENCE_TOKEN: 't', CACHE_DIR: root, PRIORITIES_PAGE_ID: '42' },
    'Europe/Kyiv',
    copy,
  );
  assert.deepEqual(
    [without instanceof NoCredentials, none, mirrored instanceof JiraMirror, page],
    [true, null, true, null],
  );
  assert.deepEqual([ranked instanceof ConfluencePriorities, existsSync(join(root, 'jira', 'items'))], [true, true]);
});

test('the chart reads the calendar API once consent is saved, else the iCal address', () => {
  const root = folder();
  const token = join(root, 'token.json');
  const env = makeCalendarEnv(token);
  assert.ok(timeOffCalendar(env, 'Europe/Kyiv', token) instanceof IcsCalendar);
  writeFileSync(token, '{"refresh_token": "r", "client_id": "c", "client_secret": "s", "type": "authorized_user"}');
  assert.ok(timeOffCalendar(env, 'Europe/Kyiv', token) instanceof GoogleCalendar);
  assert.equal(timeOffCalendar({}, 'Europe/Kyiv', join(root, 'none')), null);
});

test('the authorize command asks the consent with the files and the port', async () => {
  const root = folder();
  const asked: [string, number][] = [];
  const env = { GOOGLE_OAUTH_CLIENT_FILE: join(root, 'c.json'), GOOGLE_CALENDAR_TOKEN_FILE: join(root, 't.json') };
  const said: string[] = [];
  const code = await authorizeCalendar(
    env,
    (line) => said.push(line),
    (client, port) => {
      asked.push([client, port]);
      return Promise.resolve('{}');
    },
  );
  assert.deepEqual([code, asked], [0, [[join(root, 'c.json'), 8765]]]);
  assert.deepEqual(said, [`Saved ${join(root, 't.json')}. Restart the chart: docker compose up -d`]);
});

test('the authorize command prints the token on standard output and says where to keep it', async () => {
  const root = folder();
  const env = { GOOGLE_OAUTH_CLIENT_FILE: join(root, 'c.json'), GOOGLE_CALENDAR_TOKEN_FILE: '-' };
  const said: string[] = [];
  const printed = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  const code = await authorizeCalendar(
    env,
    (line) => said.push(line),
    () => Promise.resolve('{}'),
  );
  const calls = [...printed.mock.calls];
  printed.mockRestore();
  assert.deepEqual(
    [code, said, calls],
    [0, ['Printed the token: keep it as secrets/google-calendar-token.json, then docker compose up -d'], [['{}\n']]],
  );
});

test('the run serves until it is told to stop, then ends with 0', async () => {
  await withDatabase(async (url) => {
    const { code, logged } = await servedUntilStopped([], { ...baseEnv(folder()), DATABASE_URL: url });
    assert.equal(code, 0);
    assert.match(logged, /"message":"Vikha on port \d+"/u);
    assert.deepEqual([await schedulesIn(url), await othersOn(url)], [[], 0]);
  });
});

test('a run told to stop before it serves closes at once', async () => {
  await withDatabase(async (url) => {
    const world = makeWorld({
      env: { ...baseEnv(folder()), DATABASE_URL: url },
      say: () => undefined,
      stop: AbortSignal.abort(),
      events: new FakeProcess(),
    });
    assert.equal(await main([], world), 0);
  });
});

test('the commands are named by the arguments', async () => {
  const root = folder();
  const said: string[] = [];
  const env = { GOOGLE_OAUTH_CLIENT_FILE: join(root, 'c.json'), GOOGLE_CALENDAR_TOKEN_FILE: join(root, 't.json') };
  const world = makeWorld({
    env,
    say: (line: string) => said.push(line),
    stop: new AbortController().signal,
    flow: () => Promise.resolve('{}'),
  });
  assert.equal(await main(['authorize-calendar'], world), 0);
  await assert.rejects(main(['import-payments'], world), /DATABASE_URL is not set/u);
  assert.equal(said.length, 1);
});

test('the authorize command reads the default client file, on the port it is given', async () => {
  const root = folder();
  const asked: [string, number][] = [];
  const env = { GOOGLE_CALENDAR_TOKEN_FILE: join(root, 't.json'), OAUTH_PORT: '9000' };
  const flow = (client: string, port: number): Promise<string> => (asked.push([client, port]), Promise.resolve('{}'));
  assert.equal(await authorizeCalendar(env, () => undefined, flow), 0);
  assert.deepEqual(asked, [['/secrets/google-oauth-client.json', 9000]]);
});

test('the authorize command with no flow given asks the consent from the client file it names', async () => {
  const root = folder();
  const env = {
    GOOGLE_OAUTH_CLIENT_FILE: join(root, 'missing.json'),
    GOOGLE_CALENDAR_TOKEN_FILE: join(root, 't.json'),
  };
  const world = makeWorld({ env, say: () => undefined, stop: new AbortController().signal });
  await assert.rejects(
    main(['authorize-calendar'], world),
    /ENOENT: no such file or directory, open '.*missing\.json'/u,
  );
});

test('a pull from Jira is stamped with the minute in the team time zone', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T18:15:00Z') });
  try {
    const site = { ATLASSIAN_SITE: 'https://93.184.216.34' };
    const copy = { folder: folder(), lasting: null, shape: USUAL_SHAPE };
    const [mirror] = atlassian({ ...makeAccountEnv(), ...site, CONFLUENCE_TOKEN: 't' }, 'Europe/Kyiv', copy);
    await mirror.pull();
    assert.equal(await mirror.pulledAt(), '2026-12-03T20:15');
  } finally {
    vi.useRealTimers();
  }
});
