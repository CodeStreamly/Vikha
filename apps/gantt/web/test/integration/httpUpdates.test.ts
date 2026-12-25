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

void test('#374: a channel chosen is PUT /api/updates/channel; the reason it was refused is the rejection', async () => {
  const s = fakeServer(200, { channel: { value: 'edge', locked: false, by: 'Dana', at: '2026-12-20T09:00:00Z' } });
  await httpUpdates(s.fetchFn).choose('edge');
  assert.deepEqual(s.calls, ['PUT /api/updates/channel {"channel":"edge"}']);
  const locked = fakeServer(422, { error: 'the copy sets its channel itself' });
  await assert.rejects(httpUpdates(locked.fetchFn).choose('stable'), /the copy sets its channel itself/u);
  await assert.rejects(httpUpdates(fakeServer(200, {}).fetchFn).choose('stable'), /HTTP 200/u);
});

void test('a turn of the night updates is PUT /api/updates/night; the reason it was refused is the rejection', async () => {
  const s = fakeServer(200, { night: { locked: false, on: false, last: null } });
  await httpUpdates(s.fetchFn).turnNight(false);
  assert.deepEqual(s.calls, ['PUT /api/updates/night {"on":false}']);
  const locked = fakeServer(422, { error: 'the copy sets its night updates itself' });
  await assert.rejects(httpUpdates(locked.fetchFn).turnNight(true), /the copy sets its night updates itself/u);
  await assert.rejects(httpUpdates(fakeServer(200, {}).fetchFn).turnNight(true), /HTTP 200/u);
});

void test("the server's refusal is the rejection", async () => {
  await assert.rejects(
    httpUpdates(fakeServer(422, { error: '1.3.0 is not newer than the running 1.4.0' }).fetchFn).start('1.3.0'),
    /1.3.0 is not newer than the running 1.4.0/,
  );
});

void test('an answer that is not the versions is an error', async () => {
  const bodies = [{ updates: null }, { updates: { current: '1.4.0' } }, { updates: { problem: 7 } }, 'x'];
  const refusals = await Promise.all(
    bodies.map((body) =>
      httpUpdates(fakeServer(200, body).fetchFn)
        .status()
        .then(
          () => 'read',
          (error: unknown) => (error instanceof Error && error.message.includes('HTTP 200') ? 'refused' : 'other'),
        ),
    ),
  );
  assert.deepEqual(refusals, ['refused', 'refused', 'refused', 'refused']);
  const wrongProblem = { updates: { ...serverUpdates(), problem: 7 } };
  await assert.rejects(httpUpdates(fakeServer(200, wrongProblem).fetchFn).status(), /HTTP 200/);
  const noProblem = { updates: { current: '1.4.0', build: 'x', builtAt: '', problem: null } };
  assert.equal((await httpUpdates(fakeServer(200, noProblem).fetchFn).status()).problem, null);
});

void test('a check is POST /api/updates/check, answering the status read now; its failure is the rejection', async () => {
  const s = fakeServer(200, { updates: serverUpdates() });
  const checked = await httpUpdates(s.fetchFn).check();
  await assert.rejects(
    httpUpdates(fakeServer(502, { error: 'The check for updates failed: connect ETIMEDOUT' }).fetchFn).check(),
    /The check for updates failed: connect ETIMEDOUT/u,
  );
  assert.deepEqual([s.calls, checked.current], [['POST /api/updates/check'], '1.4.0']);
});
