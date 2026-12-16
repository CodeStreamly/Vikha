// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Versions and updates over HTTP: the requests that read them and start an update, and how answers come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpUpdates } from '../../src/infrastructure/httpUpdates.ts';
import { fakeServer, serverUpdates } from '../fixtures.ts';

void test('status is GET /api/updates, and start is POST /api/updates with the version', async () => {
  const s = fakeServer(200, { updates: serverUpdates(), progress: { state: 'running' } });
  const source = httpUpdates(s.fetchFn);
  assert.equal((await source.status()).latest?.version, '1.5.0');
  await source.start('1.5.0');
  assert.deepEqual(s.calls, ['GET /api/updates', 'POST /api/updates {"version":"1.5.0"}']);
});

void test("the server's refusal is the rejection", async () => {
  await assert.rejects(
    httpUpdates(fakeServer(422, { error: '1.3.0 is not newer than the running 1.4.0' }).fetchFn).start('1.3.0'),
    /1.3.0 is not newer than the running 1.4.0/,
  );
});

void test('an answer that is not the versions is an error', async () => {
  for (const body of [{ updates: null }, { updates: { current: '1.4.0' } }, { updates: { problem: 7 } }, 'x']) {
    await assert.rejects(httpUpdates(fakeServer(200, body).fetchFn).status(), /HTTP 200/);
  }
  const wrongProblem = { updates: { ...serverUpdates(), problem: 7 } };
  await assert.rejects(httpUpdates(fakeServer(200, wrongProblem).fetchFn).status(), /HTTP 200/);
  const noProblem = { updates: { current: '1.4.0', build: 'x', builtAt: '', problem: null } };
  assert.equal((await httpUpdates(fakeServer(200, noProblem).fetchFn).status()).problem, null);
});
