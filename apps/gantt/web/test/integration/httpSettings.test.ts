// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings over HTTP: the requests that read and keep them with their version, and how the server's answers
 * come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError } from '../../src/application/ports.ts';
import { fakeServer, makeShared } from '../fixtures.ts';
import { httpSettings } from '../../src/infrastructure/httpSettings.ts';

void test('read is GET /api/settings with the version; save is PUT with the settings and the version read', async () => {
  const s = fakeServer(200, { settings: { lang: 'en' }, version: 3 });
  const store = httpSettings(s.fetchFn);
  assert.deepEqual(await store.read(), { settings: { lang: 'en' }, version: 3 });
  assert.equal(await store.save(makeShared({ deadlines: { acmeapp: 'ongoing' } }), 3), 3);
  assert.deepEqual(s.calls, [
    'GET /api/settings',
    `PUT /api/settings ${JSON.stringify({ settings: makeShared({ deadlines: { acmeapp: 'ongoing' } }), version: 3 })}`,
  ]);
});

void test('nothing saved yet reads as null; the first save goes over a null version, and an answer keeping none is an error', async () => {
  const s = fakeServer(200, { settings: null, version: null });
  assert.equal(await httpSettings(s.fetchFn).read(), null);
  await assert.rejects(httpSettings(s.fetchFn).save(makeShared(), null), /The server kept no settings/u);
  assert.equal(s.calls[1], `PUT /api/settings ${JSON.stringify({ settings: makeShared(), version: null })}`);
});

void test("the server's refusal is the rejection; a body without settings or version is an error", async () => {
  await assert.rejects(
    httpSettings(fakeServer(400, { error: 'settings too large' }).fetchFn).save(makeShared(), 1),
    /settings too large/u,
  );
  await assert.rejects(httpSettings(fakeServer(200, 'not json').fetchFn).read(), /HTTP 200/u);
  await assert.rejects(httpSettings(fakeServer(200, { settings: {} }).fetchFn).read(), /HTTP 200/u);
  await assert.rejects(httpSettings(fakeServer(200, { version: 3 }).fetchFn).read(), /HTTP 200/u);
});

void test('a save over a version no longer kept is a ConflictError with what the server says differs', async () => {
  const refused = httpSettings(fakeServer(409, { error: 'these differ now: horizonWeeks' }).fetchFn).save(
    makeShared(),
    1,
  );
  await assert.rejects(refused, (error: unknown) => error instanceof ConflictError);
  await assert.rejects(refused, /these differ now: horizonWeeks/u);
});

void test('both requests ask for JSON, and the save says it sends JSON', async () => {
  const headers: Record<string, string>[] = [];
  const store = httpSettings(async (_input, init) => {
    headers.push(init.headers);
    return { ok: true, status: 200, json: async () => ({ settings: {}, version: 1 }) };
  });
  await store.read();
  await store.save(makeShared(), 1);
  assert.deepEqual(headers, [
    { Accept: 'application/json' },
    { Accept: 'application/json', 'Content-Type': 'application/json' },
  ]);
});
