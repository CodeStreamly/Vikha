// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's connected clients: listed with their name, when they were connected, when they last called and their
 * rights; a change of rights holds for the tokens already handed out, and a disconnected client stops at once.
 *
 * @remarks
 * The counting secrets make the Acme Agent `client-1`, its grant `client-2` and its access token `secret-2`; the
 * clock stands at 1 800 000 000 until a test moves it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { NotFoundError } from '../../src/application/money.ts';
import { makeAccess, makeCodePlace } from '../access.ts';
import {
  makeAuthorizationAsk,
  makeGrant,
  makeGrantPerson,
  makeRegistration,
  makeTokenAsk,
  RESOURCE,
} from '../factories.ts';

/** The use cases after the person allowed the Acme Agent to read and it took its first tokens. */
async function connected(): Promise<ReturnType<typeof makeAccess>> {
  const made = makeAccess();
  await made.access.register(makeRegistration());
  await made.access.allow(await made.access.check(makeAuthorizationAsk(), RESOURCE), [makeCodePlace()]);
  await made.tokens.exchange(makeTokenAsk());
  return made;
}

/** The name of the error the promise rejects with; `none` when it resolves. */
async function rejectionOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(
    () => 'none',
    (error: unknown) => (error instanceof NotFoundError ? `NotFoundError: ${error.message}` : String(error)),
  );
}

test('a connected client is listed with its name, when it was connected, never used yet and its rights', async () => {
  const { connections } = await connected();
  assert.deepEqual(await connections.list(), [
    {
      ...{ grant: 'client-2', name: 'Acme Agent', connectedAt: 1_800_000_000, lastUsedAt: null, rights: 'read' },
      person: null,
    },
  ]);
});

test('a call with the access token is the moment the client was last used', async () => {
  const { connections, tokens, moment } = await connected();
  moment.at = 1_800_000_600;
  await tokens.called(makeGrant());
  assert.deepEqual(
    (await connections.list()).map((client) => client.lastUsedAt),
    [1_800_000_600],
  );
});

test('a change of rights holds for the access token already handed out', async () => {
  const { connections, tokens } = await connected();
  await connections.change('client-2', 'propose');
  assert.deepEqual(
    [(await connections.list()).map((client) => client.rights), (await tokens.verify('secret-2', RESOURCE))?.rights],
    [['propose'], 'propose'],
  );
});

test('a disconnected client leaves the list and its access token stops at once', async () => {
  const { connections, tokens } = await connected();
  await connections.revoke('client-2');
  assert.deepEqual([await connections.list(), await tokens.verify('secret-2', RESOURCE)], [[], null]);
});

test('a client never connected, or disconnected already, can be neither changed nor disconnected', async () => {
  const { connections } = await connected();
  await connections.revoke('client-2');
  assert.deepEqual(
    [
      await rejectionOf(connections.change('client-9', 'propose')),
      await rejectionOf(connections.revoke('client-9')),
      await rejectionOf(connections.change('client-2', 'propose')),
      await rejectionOf(connections.revoke('client-2')),
    ],
    ['NotFoundError: client-9', 'NotFoundError: client-9', 'NotFoundError: client-2', 'NotFoundError: client-2'],
  );
});

test('AC5: a workspace added is connected from the moment it was added, the others from when they were', async () => {
  const { connections, store, moment } = await connected();
  moment.at += 600;
  const was = [{ workspace: 'workspace-1', rights: 'read' }] as const;
  const known = [{ workspace: 'quill-1', person: makeGrantPerson() }];
  await connections.move({ connection: 'client-2', known, was: [], to: [{ ...was[0], workspace: 'quill-1' }] });
  assert.deepEqual(
    (await store.ofClient('client-1')).map(({ workspace, connectedAt }) => [workspace, connectedAt]),
    [
      ['workspace-1', 1_800_000_000],
      ['quill-1', 1_800_000_600],
    ],
  );
});
