// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Deleting the workspace over HTTP: its owner, naming it, deletes it and is signed out; anyone else, another name or a
 * malformed body deletes nothing; the session then says the copy is empty.
 *
 * @remarks
 * Called without a socket, as the router answers; the sign-in server is in memory (`test/signingIn.ts`), where
 * `access-1` is Dana's live token; Dana is on the workspace's team, its owner unless a test names another.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { makeEmail } from '../factories.ts';
import { makeKeptWorkspace, openCopy, type MemoryCopy } from '../copying.ts';
import { folder, KeptReports, services } from '../serving.ts';
import type { MemoryIdentities } from '../signingIn.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { cookiesSet, makeOwnerSession } from '../signingIn.ts';

/** The copy owned by this email (Dana's by default), the sign-in server and the app: Dana signed in with `access-1`. */
async function deleting(owner = makeEmail()): Promise<{
  readonly memory: MemoryCopy;
  readonly identities: MemoryIdentities;
  /** Send this body to the path (the delete by default) with this access token; an empty body is a GET. */
  readonly send: (access: string, body: string, path?: string) => Promise<Response>;
}> {
  const { memory, identities, app: routes } = await makeSignedInApp(owner);
  const send = async (access: string, body: string, path = '/api/workspace/delete'): Promise<Response> =>
    routes.fetch(
      new Request(`http://127.0.0.1${path}`, {
        method: body === '' ? 'GET' : 'POST',
        body: body === '' ? null : body,
        headers: {
          ...{ Host: '127.0.0.1', 'Content-Type': 'application/json', 'Content-Length': String(body.length) },
          Cookie: `vikha_access=${access}; vikha_refresh=refresh-1`,
        },
      }),
    );
  return { memory, identities, send };
}

/** An answer's status and its JSON body, or null when it has none. */
async function read(answer: Response): Promise<readonly [number, unknown]> {
  const text = await answer.text();
  return [answer.status, text === '' ? null : JSON.parse(text)];
}

test('its owner, naming it, deletes the workspace: 204, the session ended and its cookies dropped', async () => {
  const { memory, identities, send } = await deleting();
  const answer = await send('access-1', JSON.stringify({ name: 'Acme' }));
  assert.deepEqual(
    [answer.status, cookiesSet(answer.headers.get('set-cookie') ?? undefined).length, identities.ended],
    [204, 3, ['access-1']],
  );
  assert.deepEqual([memory.copy.isEmpty(), memory.store.wipes], [true, 1]);
});

test('#464: asked to tell, the delete says whether the workspace was the copy’s last, its person signed out all the same', async () => {
  const answers: unknown[] = [];
  for (const beside of [[], [{ ...makeKeptWorkspace(), id: 'workspace-9', address: 'lumen' }]]) {
    const { memory, identities, send } = await deleting();
    memory.store.beside.push(...beside);
    const answer = await send('access-1', JSON.stringify({ name: 'Acme', tell: 'last' }));
    const dropped = cookiesSet(answer.headers.get('set-cookie') ?? undefined).length;
    answers.push([answer.headers.get('content-type'), await read(answer), dropped, identities.ended]);
  }
  const type = 'application/json; charset=utf-8';
  assert.deepEqual(answers, [
    [type, [200, { last: true }], 3, ['access-1']],
    [type, [200, { last: false }], 3, ['access-1']],
  ]);
});

test('a member who is not its owner is refused with 403, and nothing is deleted', async () => {
  const { memory, send } = await deleting(makeEmail('omar'));
  assert.deepEqual(
    [await read(await send('access-1', JSON.stringify({ name: 'Acme' }))), memory.store.wipes],
    [[403, { error: "Only the workspace's owner may delete it" }], 0],
  );
});

test('its owner naming another workspace is refused with 422, and stays signed in', async () => {
  const { memory, identities, send } = await deleting();
  assert.deepEqual(
    [await read(await send('access-1', JSON.stringify({ name: 'Lumen' }))), memory.store.wipes, identities.ended],
    [[422, { error: "Type the workspace's name, Acme, to delete it" }], 0, []],
  );
});

test('a body without a name, with more than a name, or not JSON is refused with 400 and the reason', async () => {
  const { memory, send } = await deleting();
  const answers = [
    await read(await send('access-1', '{}')),
    await read(await send('access-1', JSON.stringify({ name: 'Acme', force: true }))),
    await read(await send('access-1', 'Acme')),
  ];
  assert.deepEqual(
    [answers, memory.store.wipes],
    [
      [
        [400, { error: 'Invalid input: expected string, received undefined' }],
        [400, { error: 'Unrecognized key: "force"' }],
        [400, { error: `Unexpected token 'A', "Acme" is not valid JSON` }],
      ],
      0,
    ],
  );
});

test('without a session the delete is refused with 401', async () => {
  const { memory, identities, send } = await deleting();
  identities.renewals.clear();
  assert.deepEqual(
    [(await send('access-9', JSON.stringify({ name: 'Acme' }))).status, memory.copy.isEmpty()],
    [401, false],
  );
});

test('with an expired access token the renewed session is the one ended, and no renewed cookie is sent back', async () => {
  const { identities, send } = await deleting();
  const answer = await send('access-0', JSON.stringify({ name: 'Acme' }));
  assert.deepEqual(
    [
      answer.status,
      cookiesSet(answer.headers.get('set-cookie') ?? undefined),
      identities.ended,
      [...identities.live.keys()],
    ],
    [
      204,
      [
        'vikha_access=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
        'vikha_refresh=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
        'vikha_who=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
      ],
      ['access-2'],
      ['access-1'],
    ],
  );
});

test('signing out with an expired access token ends the renewed session and drops the cookies only', async () => {
  const { identities, send } = await deleting();
  const answer = await send('access-0', '{}', '/api/sign-out');
  assert.deepEqual(
    [answer.status, cookiesSet(answer.headers.get('set-cookie') ?? undefined).length, identities.ended],
    [204, 3, ['access-2']],
  );
});

test('the session names the owner as owner before the delete, and after it says the copy is empty', async () => {
  const { send } = await deleting();
  const before = await read(await send('access-1', '', '/api/session'));
  await send('access-1', JSON.stringify({ name: 'Acme' }));
  const after = await read(await send('access-1', '', '/api/session'));
  assert.deepEqual(
    [before, after],
    [makeOwnerSession(), [401, { error: 'Sign in first', ways: ['google', 'name'], empty: true, names: [] }]],
  );
});

test('a copy without sign-in and without a workspace says it is empty', async () => {
  const root = folder();
  const routes = makeApp(
    { ...(await services(root, new KeptReports())), workspace: (await openCopy()).copy },
    {
      static: root,
      hosts: new Set(),
    },
  );
  const answer = await routes.fetch(new Request('http://127.0.0.1/api/session', { headers: { Host: '127.0.0.1' } }));
  assert.deepEqual(await read(answer), [401, { error: 'Enter first', ways: ['name'], empty: true, names: [] }]);
});

test('a delete the database fails is answered 500 with its request id, and the session is kept', async () => {
  const { memory, identities, send } = await deleting();
  memory.store.wipe = () => Promise.reject(new Error('the database went away'));
  const [status, body] = await read(await send('access-1', JSON.stringify({ name: 'Acme' })));
  assert.deepEqual(
    [status, Object.keys(body ?? {}), memory.copy.isEmpty(), identities.ended],
    [500, ['error', 'code'], false, []],
  );
});
