// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The viewer's own name and photo over HTTP: each change put with whose it is, the photo read back as a `data:` address. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpProfile } from '../../src/infrastructure/httpProfile.ts';
import { fakeServer } from '../fixtures.ts';

/** The endpoints over a server that answers every request so, a photo as a PNG or with no type; its requests go to `calls`. */
function profileOver(
  status: number,
  body: unknown,
  type: string | null = 'image/png',
): ReturnType<typeof httpProfile> & { readonly calls: string[] } {
  const { calls, fetchFn } = fakeServer(status, body);
  const headers = new Headers(type === null ? {} : { 'Content-Type': type });
  const picture = { headers, arrayBuffer: () => Promise.resolve(BYTES) };
  return { calls, ...httpProfile(async (input, init) => ({ ...(await fetchFn(input, init)), ...picture })) };
}

/** The first bytes of a PNG and one no text holds. */
const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff]).buffer;

void test('AC4: a name and a photo are put with the person they are of', async () => {
  const profile = profileOver(200, { kept: true });
  await profile.keep('dev-1', { name: 'Dana Rivers' });
  await profile.keep('dev-1', { picture: null });
  assert.deepEqual(profile.calls, [
    'PUT /api/profile {"person":"dev-1","name":"Dana Rivers"}',
    'PUT /api/profile {"person":"dev-1","picture":null}',
  ]);
});

void test('AC9: a refused change says the server’s reason', async () => {
  const profile = profileOver(400, { error: 'a PNG, JPEG or WebP picture of at most 1 MB' });
  await assert.rejects(profile.keep('dev-1', { picture: 'data:image/gif;base64,R0lG' }), {
    message: 'a PNG, JPEG or WebP picture of at most 1 MB',
  });
});

void test('AC6: the photo is read by its person as a picture, and as none when they put in none', async () => {
  const [some, none] = [profileOver(200, null), profileOver(404, { error: 'Not Found' })];
  assert.deepEqual(
    [await some.picture('a/b'), await none.picture('dev-1'), some.calls],
    ['data:image/png;base64,iVBOR/8=', null, ['GET /api/people/a%2Fb/picture']],
  );
});

void test('AC9: a change the server does not say it kept is a failure, never taken for kept', async () => {
  const [unsaid, denied] = [profileOver(200, {}), profileOver(200, { kept: false })];
  await assert.rejects(unsaid.keep('dev-1', { name: 'Dana Rivers' }), { message: 'HTTP 200' });
  await assert.rejects(denied.keep('dev-1', { name: 'Dana Rivers' }), { message: 'HTTP 200' });
});

void test('AC6: a photo the server sends with no type is handed on with none', async () => {
  assert.equal(await profileOver(200, null, null).picture('dev-1'), 'data:;base64,iVBOR/8=');
});

void test('AC9: a photo that cannot be read is said so, never taken for none', async () => {
  await assert.rejects(profileOver(500, { error: 'broken' }).picture('dev-1'), { message: 'broken' });
});
