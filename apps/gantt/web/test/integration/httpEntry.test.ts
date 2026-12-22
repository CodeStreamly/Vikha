// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The way into the copy over HTTP for a page of its own: the session read, a name entered and the session read after
 * it, and a failure reported with the reason to show.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpEntry } from '../../src/infrastructure/httpEntry.ts';
import { fakeServer, reporter } from '../fixtures.ts';
import { makeSignedInPerson } from '../signingIn.ts';

void test('the session is the server’s, and a name entered is posted, then the session read to see it was kept', async () => {
  const [server, seen] = [fakeServer(200, { person: makeSignedInPerson(), ways: ['name'] }), reporter()];
  const { session, enter } = httpEntry(server.fetchFn, seen);
  const read = await session.read();
  assert.deepEqual(
    [read.ways, await enter('Ola'), server.calls, seen.reports],
    [['name'], null, ['GET /api/session', 'POST /api/who {"name":"Ola"}', 'GET /api/session'], []],
  );
});

void test('an entry the server fails is reported, and the person is told to try again', async () => {
  const seen = reporter();
  const reason = await httpEntry(fakeServer(500, { error: 'boom' }).fetchFn, seen).enter('Ola');
  assert.deepEqual([reason, seen.reports], ['Entering failed; try again', [['boom', { action: 'enter' }]]]);
});
