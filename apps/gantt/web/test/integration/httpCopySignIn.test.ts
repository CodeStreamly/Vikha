// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in over HTTP (#430): read by who may set it up and nobody else, each act a request of its own, and
 * an answer the page cannot read refused whole.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRIAL_FAILURES, type CopySignIn } from '@vikha/domain';
import { SignInRefusedError } from '../../src/application/copySignIn.ts';
import { NoAccessError } from '../../src/application/noAccess.ts';
import { RequestRefusedError } from '../../src/application/ports.ts';
import { httpCopySignIn } from '../../src/infrastructure/httpCopySignIn.ts';
import { outcomesOf } from '../calls.ts';
import { AT, makeCopySignIn, makeFailedBeside, makeInUse, makeSaved, makeUnreadable } from '../copySignIn.ts';
import { fakeServer } from '../fixtures.ts';

/** What the page reads when the server answers so. */
function readAt(status: number, answer: unknown): Promise<CopySignIn | null> {
  return httpCopySignIn(fakeServer(status, answer).fetchFn).read();
}

void test('AC4: every state the server answers is read as it is, and nothing the shape does not name', async () => {
  const states = [
    ...[makeCopySignIn(), makeSaved(), makeInUse(), makeFailedBeside()],
    ...[makeInUse({ state: 'unreadable', tested: null }), makeSaved({ willLinkOwner: false })],
  ];
  const read = await Promise.all(states.map((state) => readAt(200, { ...state, secret: 'client-secret-2' })));
  assert.deepEqual(read, states);
});

void test('#763: every kind a trial fails for is read, a secret the copy cannot open among them', async () => {
  const states = TRIAL_FAILURES.map((kind) => makeFailedBeside({ failure: { kind, reason: '', at: AT } }));
  const read = await Promise.all(states.map((state) => readAt(200, state)));
  assert.deepEqual(read, states);
});

void test('AC1: to one the server refuses, and on a copy whose environment sets its sign-in, there is none to set up', async () => {
  const refused = await readAt(403, { error: 'Only the owner of this copy sets up its Google sign-in' });
  assert.deepEqual([refused, await readAt(404, { error: 'Not Found' })], [null, null]);
});

void test('AC1: a person signed out, and a server that failed, are not told as a copy with none', async () => {
  await assert.rejects(readAt(401, { error: 'Sign in first' }), NoAccessError);
  await assert.rejects(readAt(500, { error: 'Something went wrong on the server' }), /Something went wrong/u);
});

void test('AC4: a read that failed is no answer, whatever its body holds', async () => {
  await assert.rejects(readAt(502, makeInUse()), { message: 'HTTP 502' });
});

void test('AC4: an answer the page cannot read is refused whole', async () => {
  const outcomes = await outcomesOf(makeUnreadable(), (answer) => readAt(200, answer));
  assert.deepEqual(outcomes, Array<string>(21).fill('HTTP 200'));
});

void test('AC4, AC6: the client is saved with PUT, the one on trial dropped and all removed with DELETE, each answering how it stands', async () => {
  const s = fakeServer(200, makeSaved());
  const store = httpCopySignIn(s.fetchFn);
  const client = { clientId: 'client-2', secret: null, audience: 'anyone' } as const;
  const answers = [await store.save(client), await store.drop(), await store.remove()];
  assert.deepEqual(answers, [makeSaved(), makeSaved(), makeSaved()]);
  assert.deepEqual(s.calls, [
    `PUT /api/copy/sign-in ${JSON.stringify(client)}`,
    'DELETE /api/copy/sign-in/trial',
    'DELETE /api/copy/sign-in',
  ]);
});

void test('AC1, AC4: an act the server refuses says why; one that failed there is no refusal', async () => {
  const kinds: string[] = [];
  for (const status of [400, 401, 403, 404, 500]) {
    const { fetchFn } = fakeServer(status, { error: 'Enter the secret' });
    const failure: unknown = await httpCopySignIn(fetchFn)
      .remove()
      .catch((error: unknown) => error);
    kinds.push(failure instanceof RequestRefusedError ? `refused: ${failure.message}` : String(failure));
  }
  assert.deepEqual(kinds, [...Array<string>(4).fill('refused: Enter the secret'), 'Error: Enter the secret']);
});

void test('#430: a refusal the settings have words for is of its kind, any other says the server’s sentence alone', async () => {
  const answers = [
    [403, { error: 'Only the owner' }],
    [400, { error: 'Type the secret', reason: 'no-secret' }],
    [400, { error: 'Not a client' }],
    [404, { error: 'Not Found', reason: 'odd' }],
  ] as const;
  const kinds: unknown[] = [];
  for (const [status, answer] of answers) {
    const failure: unknown = await httpCopySignIn(fakeServer(status, answer).fetchFn)
      .drop()
      .catch((error: unknown) => error);
    kinds.push(failure instanceof SignInRefusedError ? [failure.kind, failure.message] : String(failure));
  }
  assert.deepEqual(kinds, [
    ['notAllowed', 'Only the owner'],
    ['noSecret', 'Type the secret'],
    'Error: Not a client',
    'Error: Not Found',
  ]);
});
