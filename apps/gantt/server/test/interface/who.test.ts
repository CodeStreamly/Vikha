// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name over HTTP: the name kept in a cookie the page cannot read, the session
 * naming the person by that name (#379), forgetting them, the refusals, the way offered beside sign-in, the names
 * listed, and none of it on a public host.
 *
 * @remarks
 * Called without a socket, as the router answers. The copy's workspace is in memory (`test/copying.ts`): Dana (dev-1,
 * with her email) and Pat (pm-1, with none), owned by nobody yet. `plan.acme.example` is a public host the copy
 * answers.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { makeApp } from '../../src/interface/http.ts';
import type { Services } from '../../src/interface/services.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { openCopy, openKeptCopy } from '../copying.ts';
import { makeNameCookie } from '../switching.ts';
import { makeKey } from '../workspaces.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeEmail } from '../factories.ts';
import { folder, KeptReports, services, signedInCopy } from '../serving.ts';
import { cookieHeader, cookiesSet, makePersonNamed } from '../signingIn.ts';
import { makeEntry } from '../naming.ts';

/** A request: the path, its JSON body (none: a GET), the Cookie header sent and the host it is sent to. */
interface Sent {
  readonly path: string;
  readonly body?: unknown;
  readonly cookie?: string;
  readonly host?: string;
}

/** A public host name the copy answers. */
const PUBLIC = 'plan.acme.example';

/** The local host names, each a kind the copy knows as its own machine's. */
const LOCAL = ['localhost', '127.0.0.1', '[::1]', 'vikha.local', 'plan.localhost', 'acme.test'];

/** Public host names that only look local. */
const LOOKALIKE = ['local.acme.example', 'acme.local.example', 'localhost.acme.example', 'acmetest', 'acme.locals'];

/** The answer's status, its JSON (null when it has no body), and the Cookie header the browser sends after it. */
type Read = readonly [number, unknown, string];

/** The app over the fixtures' services with these changed, answering these host names: how it answers a request. */
async function appOver(
  over: Partial<Services> = {},
  hosts: readonly string[] = LOCAL,
): Promise<(sent: Sent) => Promise<Read>> {
  const root = folder();
  const app = makeApp(
    { ...(await services(root, new KeptReports())), ...over },
    { static: root, hosts: new Set(hosts) },
  );
  return async ({ path, body, cookie = '', host = '127.0.0.1' }) => {
    const text = body === undefined ? null : JSON.stringify(body);
    const headers = {
      Host: host,
      'Content-Type': 'application/json',
      'Content-Length': String(text?.length ?? 0),
    };
    const answer = await app.fetch(
      new Request(`http://${host}${path}`, {
        method: text === null && !path.endsWith('sign-out') ? 'GET' : 'POST',
        body: text,
        headers: { ...headers, Cookie: cookie },
      }),
    );
    const read = await answer.text();
    const set = answer.headers.getSetCookie().join(', ');
    return [answer.status, read === '' ? null : JSON.parse(read), cookieHeader(cookiesSet(set))];
  };
}

/** The person by this name as the session names them: with no address, since a name brings none (#377). */
function makeLocalOwner(
  name: string,
  member: string | null = null,
): Omit<ReturnType<typeof makePersonNamed>, 'email'> & { email: null } {
  return { ...makePersonNamed({ name, member }), email: null };
}

test('a copy whose every name is local offers the name on each of them', async () => {
  const send = await appOver();
  const answers = await Promise.all(LOCAL.map((host) => send({ path: '/api/session', host })));
  assert.deepEqual(
    answers.map(([status]) => status),
    [401, 401, 401, 401, 401, 401],
  );
});

test('a copy that also answers a name that only looks local offers no name, even asked as localhost', async () => {
  const copies = await Promise.all(LOOKALIKE.map((name) => appOver({}, [...LOCAL, name])));
  const answers = await Promise.all(copies.map((send) => send({ path: '/api/who', body: { name: 'Ola' } })));
  assert.deepEqual(
    answers.map(([status]) => status),
    [403, 403, 403, 403, 403],
  );
});

test('a local copy asks who enters, by name only, before anyone has', async () => {
  const send = await appOver();
  assert.deepEqual(await send({ path: '/api/session' }), [
    401,
    { error: 'Enter first', ways: ['name'], empty: false, names: [] },
    '',
  ]);
});

test('AC1: the name typed is kept in a closed cookie of its own with the workspace entered, which opens', async () => {
  const send = await appOver();
  const [status, entered, cookie] = await send({ path: '/api/who', body: { name: '  Ola Berg ' } });
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set(['vikha.local']) });
  const text = '{"name":"Ola Berg"}';
  const headers = { Host: 'vikha.local', 'Content-Type': 'application/json', 'Content-Length': String(text.length) };
  const answer = await app.fetch(new Request('http://vikha.local/api/who', { method: 'POST', body: text, headers }));
  assert.deepEqual(
    [status, entered, await send({ path: '/api/session', cookie }), answer.headers.getSetCookie()],
    [
      200,
      { person: makeLocalOwner('Ola Berg') },
      [200, { person: makeLocalOwner('Ola Berg'), ways: ['name'], empty: false, names: ['Ola Berg'] }, ''],
      [
        'vikha_in_nebbb56d772d2d839ceae_1800000000=eyJ3YXkiOnsia2luZCI6Im5hbWUiLCJuYW1lIjoiT2xhIEJlcmciLCJtYXJrIjoicm04SEZqQi1yX3hUUXUwYWtRU1kwYzJMSTIxNllhcW1xWk5qRjdiZVQtVSJ9LCJlbnRlcmVkIjpbeyJpZCI6IndvcmtzcGFjZS0xIiwibmFtZSI6IkFjbWUifV19; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax',
        'vikha_workspace=workspace-1; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax',
      ],
    ],
  );
});

test('#371: a name entered in another copy, with its own key, is not taken; the session asks for one', async () => {
  const [before, anew] = [await appOver(), await appOver({ names: new Sealer(makeKey(9)) })];
  const [, , cookie] = await before({ path: '/api/who', body: { name: 'Ola Berg' } });
  assert.deepEqual(
    [await anew({ path: '/api/session', cookie }), (await before({ path: '/api/session', cookie }))[0]],
    [[401, { error: 'Enter first', ways: ['name'], empty: false, names: [] }, ''], 200],
  );
});

test('#371: a name kept as a browser kept it before several sign-ins has no mark, so the session asks', async () => {
  const send = await appOver();
  assert.deepEqual(await send({ path: '/api/session', cookie: 'vikha_who=T2xh' }), [
    401,
    { error: 'Enter first', ways: ['name'], empty: false, names: [] },
    '',
  ]);
});

test('#371: a name whose mark is not even a mark of this length is no sign-in, never a failure', async () => {
  const send = await appOver();
  const cookie = makeNameCookie('Ola', { kind: 'name', name: 'Ola', mark: 'short' });
  assert.deepEqual(await send({ path: '/api/session', cookie }), [
    401,
    { error: 'Enter first', ways: ['name'], empty: false, names: [] },
    '',
  ]);
});

test('a name the copy keeps opens nothing with a mark the copy did not give', async () => {
  const send = await appOver();
  await send({ path: '/api/who', body: { name: 'Ola' } });
  const cookie = makeNameCookie('Ola', { kind: 'name', name: 'Ola', mark: 'forged' });
  assert.deepEqual(await send({ path: '/api/session', cookie }), [
    401,
    { error: 'Enter first', ways: ['name'], empty: false, names: ['Ola'] },
    '',
  ]);
});

test('signing out forgets the person, and the session asks again', async () => {
  const send = await appOver();
  const [, , cookie] = await send({ path: '/api/who', body: { name: 'Ola' } });
  const [status, , left] = await send({ path: '/api/sign-out', cookie });
  assert.deepEqual(
    [status, left, await send({ path: '/api/session', cookie: left })],
    [204, '', [401, { error: 'Enter first', ways: ['name'], empty: false, names: ['Ola'] }, '']],
  );
});

test('the one person of a local copy with a demo of their own is in its PM seat', async () => {
  const { copy, members } = await openCopy();
  const send = await appOver({ workspace: copy, entry: makeEntry(copy), team: new TeamAccess(copy, members) });
  await copy.welcome({ id: nameEmail('Ola Berg'), email: nameEmail('Ola Berg'), name: 'Ola Berg' });
  const [status, body] = await send({ path: '/api/who', body: { name: 'Ola Berg' } });
  assert.deepEqual([status, body], [200, { person: makeLocalOwner('Ola Berg', 'pm-1') }]);
});

test('a name entered into a copy whose one workspace is someone else’s is kept, and in no workspace', async () => {
  const { copy } = await openKeptCopy();
  await copy.enter(makeEmail());
  const send = await appOver({ workspace: copy, entry: makeEntry(copy) });
  const [status, body, cookie] = await send({ path: '/api/who', body: { name: 'Ola' } });
  const [told, session] = await send({ path: '/api/session', cookie });
  assert.deepEqual([status, body, told], [200, { person: { name: 'Ola', email: null } }, 403]);
  assert.partialDeepStrictEqual(session, { reason: 'no-workspace', account: { name: 'Ola', email: null } });
});

test('a body that is not a name is refused 400 and sets no cookie', async () => {
  const send = await appOver();
  const bodies = [{ name: ' ' }, {}, { name: 'x'.repeat(201) }, { name: 'Ola', email: makeEmail('ola') }];
  const answers = await Promise.all(bodies.map((body) => send({ path: '/api/who', body })));
  assert.deepEqual(
    answers.map(([status, , cookie]) => [status, cookie]),
    [
      [400, ''],
      [400, ''],
      [400, ''],
      [400, ''],
    ],
  );
});

test('AC5: a copy without sign-in on a public name refuses all but its health, whatever host is named', async () => {
  const send = await appOver({}, [PUBLIC]);
  const paths = ['/api/session', '/api/plan', '/api/who', '/'];
  const asked = [
    ...paths.map((path) => ({ path, host: PUBLIC })),
    ...paths.map((path) => ({ path, host: 'localhost' })),
  ];
  const answers = await Promise.all(asked.map((sent) => send(sent)));
  const health = await send({ path: '/health', host: PUBLIC });
  const refusal = { error: 'This copy has no sign-in set up, so it opens only on its own machine' };
  assert.deepEqual(
    [answers.map(([status, body]) => [status, body]), health[0]],
    [asked.map(() => [403, refusal]), 200],
  );
});

test('a request that names no host is refused before anything is asked of it', async () => {
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  const answer = await app.fetch(new Request('http://127.0.0.1/api/session'));
  assert.deepEqual([answer.status, await answer.json()], [403, { error: 'This server answers only on this machine' }]);
});

/**
 * The app with Google sign-in set up over a kept copy on these names, Dana signed in with the access token `access-5`.
 */
async function withSignIn(hosts: readonly string[] = LOCAL): Promise<(sent: Sent) => Promise<Read>> {
  const { copy, signIn, team } = await signedInCopy();
  return appOver({ signIn, workspace: copy, entry: makeEntry(copy), team }, hosts);
}

test('a local copy with sign-in offers the name beside it, and one entered by name passes the guard', async () => {
  const send = await withSignIn();
  const before = await send({ path: '/api/session' });
  const [entered, , cookie] = await send({ path: '/api/who', body: { name: 'Ola' } });
  const session = await send({ path: '/api/session', cookie });
  assert.deepEqual(
    [before, entered, session, (await send({ path: '/api/plan', cookie }))[0], (await send({ path: '/api/plan' }))[0]],
    [
      [401, { error: 'Sign in first', ways: ['google', 'name'], empty: false, names: [] }, ''],
      200,
      [200, { person: makeLocalOwner('Ola'), ways: ['google', 'name'], empty: false, names: ['Ola'] }, ''],
      200,
      401,
    ],
  );
});

/** The cookie a browser would hold had someone entered as Ola: forged, since a public copy never sets it. */
const FORGED = 'vikha_who=T2xh';

test('AC5: a public copy offers only its sign-in, and a forged name opens nothing, even as localhost', async () => {
  const send = await withSignIn([PUBLIC]);
  const answers = await Promise.all(
    [PUBLIC, 'localhost'].flatMap((host) => [
      send({ path: '/api/session', host, cookie: FORGED }),
      send({ path: '/api/who', body: { name: 'Ola' }, host }),
      send({ path: '/api/plan', cookie: FORGED, host }),
      send({ path: '/api/workspace/delete', body: { name: 'Acme' }, cookie: FORGED, host }),
    ]),
  );
  const refused = [
    [401, { error: 'Sign in first', ways: ['google'], empty: false }],
    [404, { error: 'Not Found' }],
    [401, { error: 'Sign in first' }],
    [401, { error: 'Sign in first' }],
  ];
  assert.deepEqual(
    answers.map(([status, body]) => [status, body]),
    [...refused, ...refused],
  );
});

test('signing out of a copy without sign-in tells the browser to drop the name it kept', async () => {
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set(['vikha.local']) });
  const headers = { Host: 'vikha.local', 'Content-Length': '0', Cookie: 'vikha_who=T2xh' };
  const answer = await app.fetch(new Request('http://vikha.local/api/sign-out', { method: 'POST', headers }));
  assert.deepEqual(
    [answer.status, answer.headers.getSetCookie()],
    [204, ['vikha_who=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax']],
  );
});
