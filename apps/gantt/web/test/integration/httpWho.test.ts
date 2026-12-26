// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine over HTTP: the name posted to `POST /api/who`, a refusal carrying the server's
 * reason, and any other answer rejected.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EntryRefusedError } from '../../src/application/who.ts';
import { httpWho } from '../../src/infrastructure/httpWho.ts';
import { fakeServer } from '../fixtures.ts';
import { makePress, makeSignedInPerson } from '../signingIn.ts';

/** What entering under this name against this server came to: entered, or whether it was a refusal and its message. */
function outcomeOf(server: ReturnType<typeof fakeServer>, name = 'Ola'): Promise<string | [boolean, string]> {
  return httpWho(server.fetchFn)
    .enter(name, makePress().signal)
    .then(
      () => 'entered',
      (error: unknown) => [error instanceof EntryRefusedError, error instanceof Error ? error.message : ''],
    );
}

void test('entering posts the name and is done when the server names the person', async () => {
  const s = fakeServer(200, { person: makeSignedInPerson() });
  assert.deepEqual([await outcomeOf(s, 'Ola Berg'), s.calls], ['entered', ['POST /api/who {"name":"Ola Berg"}']]);
});

void test('a refusal rejects with the server reason, or its status when it gives none', async () => {
  const outcomes = await Promise.all(
    [fakeServer(400, { error: 'Too small: expected string to have >=1 characters' }), fakeServer(400, {})].map((s) =>
      outcomeOf(s, ' '),
    ),
  );
  assert.deepEqual(outcomes, [
    [true, 'Too small: expected string to have >=1 characters'],
    [true, 'HTTP 400'],
  ]);
});

void test('#768 AC2: a name that opens nothing there is refused with the server reason, not a failure', async () => {
  const server = fakeServer(403, { error: 'This workspace is entered with Google', reason: 'account-only' });
  assert.deepEqual(await outcomeOf(server), [true, 'This workspace is entered with Google']);
});

void test('any other answer rejects as a failure, not a refusal', async () => {
  const outcomes = await Promise.all(
    [fakeServer(500, { error: 'boom' }), fakeServer(404, { error: 'Not Found' })].map((s) => outcomeOf(s)),
  );
  assert.deepEqual(outcomes, [
    [false, 'boom'],
    [false, 'Not Found'],
  ]);
});

void test('an answer that names nobody, or names them by a bare name, is a failure, not an entry', async () => {
  const outcomes = [
    await outcomeOf(fakeServer(200, { person: null })),
    await outcomeOf(fakeServer(200, { person: 'Ola' })),
  ];
  assert.deepEqual(outcomes, [
    [false, 'HTTP 200'],
    [false, 'HTTP 200'],
  ]);
});
