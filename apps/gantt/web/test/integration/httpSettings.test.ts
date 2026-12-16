// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings over HTTP: the requests that read and keep them, and how the server's answers come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeServer, makeShared } from '../fixtures.ts';
import { httpSettings } from '../../src/infrastructure/httpSettings.ts';

void test('read is GET /api/settings, save is PUT with the settings as JSON, a project with no deadline kept', async () => {
  const s = fakeServer(200, { settings: { lang: 'en' } });
  const store = httpSettings(s.fetchFn);
  assert.deepEqual(await store.read(), { lang: 'en' });
  await store.save(makeShared({ deadlines: { acmeapp: 'ongoing' } }));
  assert.deepEqual(s.calls, [
    'GET /api/settings',
    `PUT /api/settings ${JSON.stringify(makeShared({ deadlines: { acmeapp: 'ongoing' } }))}`,
  ]);
  assert.ok(s.calls[1]?.includes('"deadlines":{"acmeapp":"ongoing"}'));
});

void test('nothing saved yet reads as null', async () => {
  assert.equal(await httpSettings(fakeServer(200, { settings: null }).fetchFn).read(), null);
});

void test("the server's refusal is the rejection; a body without settings is an error", async () => {
  await assert.rejects(
    httpSettings(fakeServer(400, { error: 'settings too large' }).fetchFn).save(
      makeShared({ deadlines: { acmeapp: 'ongoing' } }),
    ),
    /settings too large/,
  );
  await assert.rejects(httpSettings(fakeServer(200, 'not json').fetchFn).read(), /HTTP 200/);
});
