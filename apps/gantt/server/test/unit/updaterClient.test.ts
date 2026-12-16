// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The app's side of the updater: each request carries the secret, a refusal becomes a RefusedError with the
 * updater's reason, and any other answer is an error naming its status (a fake sender, never the network).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { HttpUpdater } from '../../src/infrastructure/updaterClient.ts';
import { answer, sender } from '../http.ts';
import { progressOf } from '../updating.ts';

/** The updater of the tests. */
const ADDRESS = { url: 'http://updater:8090', secret: 'shared-secret' };

/** A progress as the updater sends it. */
const RUNNING = progressOf({ state: 'running', step: 'download', lines: ['upgrade: step download'] });

test('an update is asked with the version and the secret, and its progress read back', async () => {
  const [send, asked] = sender(answer({ progress: RUNNING }, 202));
  assert.deepEqual(await new HttpUpdater(ADDRESS, send).start('1.5.0'), RUNNING);
  assert.deepEqual(asked, [
    {
      method: 'POST',
      url: 'http://updater:8090/update',
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer shared-secret',
        'Content-Type': 'application/json',
      },
      timeout: 10,
      body: '{"version":"1.5.0"}',
    },
  ]);
});

test('the progress is read with the secret', async () => {
  const [send, asked] = sender(answer({ progress: progressOf({ state: 'done' }) }));
  assert.equal((await new HttpUpdater(ADDRESS, send).progress()).state, 'done');
  assert.deepEqual(
    asked.map((request) => [request.method, request.url, request.headers?.['Authorization']]),
    [['GET', 'http://updater:8090/progress', 'Bearer shared-secret']],
  );
});

test("the updater's refusal comes back as a RefusedError with its reason", async () => {
  const [send] = sender(answer({ error: '1.3.0 is not newer than the running 1.4.0' }, 422));
  await assert.rejects(
    new HttpUpdater(ADDRESS, send).start('1.3.0'),
    new RefusedError('1.3.0 is not newer than the running 1.4.0'),
  );
});

test('a wrong secret or a broken updater is an error naming the status', async () => {
  await assert.rejects(new HttpUpdater(ADDRESS, sender(answer({ error: 'x' }, 401))[0]).progress(), /HTTP 401/u);
  await assert.rejects(new HttpUpdater(ADDRESS, sender(answer({ error: 'x' }, 500))[0]).start('1.5.0'), /HTTP 500/u);
});
