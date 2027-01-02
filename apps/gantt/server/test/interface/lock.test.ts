// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** One login and password before a whole copy: the page and all it asks for need them, AI clients go by their own way. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { lockOf } from '../../src/copySignIn.ts';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { switcherApp } from '../switcherApp.ts';

/** The login and the password of the copy. */
const LOCK = { login: 'acme', password: 'a long: password, made' };

/** What the copy answers at these paths to a browser that sends this for itself: the status, and what it asks for. */
async function answered(
  paths: readonly string[],
  given: string | null,
  lock: typeof LOCK | null = LOCK,
): Promise<(readonly [number, string | null])[]> {
  const app = makeApp(await services(folder(), new KeptReports()), { static: folder(), hosts: new Set(), lock });
  const headers = given === null ? {} : { Authorization: given };
  return Promise.all(
    paths.map(async (path) => {
      const request = new Request(`http://127.0.0.1${path}`, { headers: { Host: '127.0.0.1', ...headers } });
      const answer = await app.fetch(request);
      return [answer.status, answer.headers.get('WWW-Authenticate')] as const;
    }),
  );
}

/** A login and a password as a browser sends them. */
function basic(login: string, password: string): string {
  return `Basic ${Buffer.from(`${login}:${password}`).toString('base64')}`;
}

test('without the login the page, the plan and the way an AI client is let in are closed, and the browser is told to ask', async () => {
  const answers = await answered(['/', '/api/plan', '/mcp/authorize', '/mcp/consent', '/healthy', '/api/health'], null);
  assert.deepEqual([...new Set(answers.map(String))], ['401,Basic realm="Vikha", charset="UTF-8"']);
  assert.equal(answers.length, 6);
});

test('the browser is told to ask when a page is opened, never for what the page itself asks for', async () => {
  const app = makeApp(await services(folder(), new KeptReports()), { static: folder(), hosts: new Set(), lock: LOCK });
  const asked = async (destination: string): Promise<readonly [string, number, string | null]> => {
    const headers = { Host: '127.0.0.1', 'Sec-Fetch-Dest': destination };
    const answer = await app.fetch(new Request('http://127.0.0.1/ds/fonts/plex.woff2', { headers }));
    return [destination, answer.status, answer.headers.get('WWW-Authenticate')];
  };
  assert.deepEqual(await Promise.all(['document', 'font', 'manifest', 'script', 'empty'].map(asked)), [
    ['document', 401, 'Basic realm="Vikha", charset="UTF-8"'],
    ['font', 401, null],
    ['manifest', 401, null],
    ['script', 401, null],
    ['empty', 401, null],
  ]);
});

test('an address that only holds one an AI client asks by itself is closed as any other', async () => {
  const paths = [
    '/api/mcp',
    '/mcp/copy/any',
    '/mcp/tokens',
    '/api/.well-known/any',
    '/awell-known/any',
    '/.well-known',
  ];
  const closed = (await answered(paths, null)).filter(([status]) => status === 401);
  assert.equal(closed.length, paths.length);
});

test('a wrong login, a wrong password and another way of asking open nothing', async () => {
  const given = [basic('acme', 'a long'), basic('Acme', LOCK.password), basic('', ''), 'Bearer acme', 'Basic %%%'];
  const answers = await Promise.all(given.map((one) => answered(['/api/plan'], one)));
  assert.deepEqual(
    answers.map(([one]) => one?.[0]),
    [401, 401, 401, 401, 401],
  );
});

test('with the login and the password the copy answers as it does without a lock', async () => {
  const [open, through] = [
    await answered(['/api/plan'], null, null),
    await answered(['/api/plan'], basic(LOCK.login, LOCK.password)),
  ];
  assert.deepEqual([open, through], [[[200, null]], [[200, null]]]);
});

test('what an AI client asks by itself needs no login of the lock', async () => {
  const paths = ['/mcp', '/mcp/copy', '/mcp/register', '/mcp/token', '/.well-known/oauth-protected-resource'];
  const asked = await answered(paths, null);
  assert.deepEqual(
    asked.filter(([, asks]) => asks?.startsWith('Basic') === true),
    [],
  );
});

test('one refused by the lock is told in words what the copy asks for', async () => {
  const app = makeApp(await services(folder(), new KeptReports()), { static: folder(), hosts: new Set(), lock: LOCK });
  const answer = await app.fetch(new Request('http://127.0.0.1/api/plan', { headers: { Host: '127.0.0.1' } }));
  assert.deepEqual(await answer.json(), { error: 'This Vikha asks for a login and a password' });
});

test('that the copy is up is told to anybody, what version of it only behind the lock', async () => {
  const app = makeApp(await services(folder(), new KeptReports()), { static: folder(), hosts: new Set(), lock: LOCK });
  const health = async (headers: Record<string, string>): Promise<unknown> =>
    (await app.fetch(new Request('http://127.0.0.1/health', { headers: { Host: '127.0.0.1', ...headers } }))).json();
  const [outside, inside] = [await health({}), await health({ Authorization: basic(LOCK.login, LOCK.password) })];
  const whole = { status: 'ok', version: '1.4.0', build: 'abc1234', jiraAsOf: '2026-12-03T19:40' };
  assert.deepEqual([outside, inside], [{ status: 'ok' }, whole]);
});

test('an address a workspace left leads nobody on without the login, nor tells there is no workspace at another', async () => {
  const { app } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'], lock: LOCK });
  const asked = [
    'https://old-acme.vikha.local/',
    'https://old-acme.vikha.local/health',
    'https://none.vikha.local/api/plan',
  ];
  const answers = asked.map(async (url) => {
    const headers = { Host: new URL(url).host, Accept: 'text/html' };
    const answer = await app.fetch(new Request(url, { headers }));
    return [answer.status, answer.headers.get('Location')];
  });
  assert.deepEqual(await Promise.all(answers), [
    [401, null],
    [200, null],
    [401, null],
  ]);
});

test('without the login an AI client is answered alike at an address of a workspace and at one of none', async () => {
  const { app } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'], lock: LOCK });
  const at = async (name: string, path: string, body?: string): Promise<unknown> => {
    const host = `${name}.vikha.local`;
    const request = { headers: { Host: host }, ...(body === undefined ? {} : { method: 'POST', body }) };
    const answer = await app.fetch(new Request(`https://${host}${path}`, request));
    const said = [await answer.text(), answer.headers.get('WWW-Authenticate') ?? 'nothing asked'];
    return [path, answer.status, ...said.map((text) => text.replaceAll(name, 'here'))];
  };
  const asked = (name: string): Promise<unknown[]> =>
    Promise.all([
      at(name, '/.well-known/oauth-protected-resource'),
      at(name, '/.well-known/oauth-protected-resource/mcp'),
      at(name, '/.well-known/oauth-authorization-server'),
      at(name, '/.well-known/other'),
      at(name, '/mcp', '{}'),
      at(name, '/mcp/copy?key=secret-1'),
      at(name, '/mcp/register', '{}'),
      at(name, '/mcp/token', 'grant_type=none'),
    ]);
  const [ofOne, ofNone] = [await asked('acme'), await asked('nobody')];
  assert.deepEqual(ofNone, ofOne);
  assert.equal(JSON.stringify(ofOne).includes('no-workspace'), false);
});

test('with the login an address of no workspace says so to an AI client as to anybody', async () => {
  const { app } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'], lock: LOCK });
  const headers = { Host: 'none.vikha.local', Authorization: basic(LOCK.login, LOCK.password) };
  const answer = await app.fetch(new Request('https://none.vikha.local/.well-known/other', { headers }));
  assert.deepEqual(
    [answer.status, await answer.json()],
    [404, { error: 'There is no workspace at this address', reason: 'no-workspace', home: 'https://vikha.local' }],
  );
});

/** The copy with host names for its workspaces, behind this lock: whether one asking at this name is let in, and is left. */
async function atNames(lock: typeof LOCK = LOCK) {
  const { app } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'], lock });
  return async (host: string, sent: Record<string, string>): Promise<[boolean, string[]]> => {
    const answer = await app.fetch(new Request(`https://${host}/health`, { headers: { Host: host, ...sent } }));
    const isLet = (await answer.text()).includes('"version"');
    return [isLet, answer.headers.getSetCookie().filter((line) => line.startsWith('vikha_lock='))];
  };
}

/** What a browser let in at the copy's own name is given to keep, and what it sends of it. */
async function letIn(lock: typeof LOCK = LOCK): Promise<{ line: string; sent: { Cookie: string } }> {
  const ask = await atNames(lock);
  const [, [line = '']] = await ask('vikha.local', { Authorization: basic(lock.login, lock.password) });
  return { line, sent: { Cookie: `theme=dark; ${line.slice(0, line.indexOf(';'))}` } };
}

test('a browser let in at one address of the copy is asked at none of its others, for thirty days', async () => {
  const { line, sent } = await letIn();
  const ask = await atNames();
  assert.match(
    line,
    /^vikha_lock=[0-9a-f]{64}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax; Domain=vikha\.local$/u,
  );
  assert.deepEqual(
    [await ask('acme.vikha.local', sent), await ask('vikha.local', sent), await ask('acme.vikha.local', {})],
    [
      [true, []],
      [true, []],
      [false, []],
    ],
  );
});

test('a browser let in at a workspace’s address is given the same as at the copy’s own', async () => {
  const [ask, { line }] = [await atNames(), await letIn()];
  const given = { Authorization: basic(LOCK.login, LOCK.password) };
  assert.deepEqual(await ask('acme.vikha.local', given), [true, [line]]);
});

test('what a browser keeps opens nothing once the login or the password is another, nor when it is made up', async () => {
  const kept = [await letIn({ ...LOCK, login: 'lumen' }), await letIn({ ...LOCK, password: 'another long password' })];
  const mark = createHash('sha256')
    .update(JSON.stringify([LOCK.login, LOCK.password]))
    .digest('hex');
  const ask = await atNames();
  const sent = [...kept.map((one) => one.sent), ...['', mark].map((value) => ({ Cookie: `vikha_lock=${value}` }))];
  const answers = await Promise.all(sent.map((one) => ask('acme.vikha.local', one)));
  assert.deepEqual(
    answers.map(([isLet]) => isLet),
    [false, false, false, false],
  );
});

test('one who keeps what opens nothing any more is asked again, and given what does', async () => {
  const [{ sent }, { line }, ask] = [await letIn({ ...LOCK, login: 'lumen' }), await letIn(), await atNames()];
  const answer = await ask('vikha.local', { ...sent, Authorization: basic(LOCK.login, LOCK.password) });
  assert.deepEqual(answer, [true, [line]]);
});

test('a copy with one address leaves the login to the browser, and one refused is given nothing to keep', async () => {
  const app = makeApp(await services(folder(), new KeptReports()), { static: folder(), hosts: new Set(), lock: LOCK });
  const given = { Host: '127.0.0.1', Authorization: basic(LOCK.login, LOCK.password) };
  const alone = await app.fetch(new Request('http://127.0.0.1/health', { headers: given }));
  const refused = await (await atNames())('vikha.local', { Authorization: basic('acme', 'a long') });
  assert.deepEqual([alone.status, alone.headers.getSetCookie(), refused], [200, [], [false, []]]);
});

test('a lock is asked for by its login and its password, and by one of them alone the copy does not start', () => {
  const [login, password] = [{ VIKHA_LOCK_LOGIN: LOCK.login }, { VIKHA_LOCK_PASSWORD: LOCK.password }];
  assert.deepEqual([lockOf({}), lockOf({ ...login, ...password })], [null, LOCK]);
  const half = { message: 'a lock needs both VIKHA_LOCK_LOGIN and VIKHA_LOCK_PASSWORD' };
  assert.throws(() => lockOf(login), half);
  assert.throws(() => lockOf(password), half);
});

test('a lock takes a password of 20 characters and none shorter, and does not repeat it', () => {
  const lockBy = (password: string) => () => lockOf({ VIKHA_LOCK_LOGIN: 'acme', VIKHA_LOCK_PASSWORD: password });
  assert.deepEqual(lockBy('abcdefghij0123456789')(), { login: 'acme', password: 'abcdefghij0123456789' });
  assert.throws(lockBy('abcdefghij012345678'), {
    message: 'VIKHA_LOCK_PASSWORD is 20 characters or more, better made than thought up',
  });
});
