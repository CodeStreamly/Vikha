// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The factories of `test/profiles.ts`: their defaults written out, and a store that keeps what it is told. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { dataAddress, makePicture, makeProfile, MemoryProfiles } from '../profiles.ts';

test('a photo is its type’s first bytes and a letter', () => {
  assert.deepEqual(
    [dataAddress(makePicture()), dataAddress(makePicture('b', 'image/jpeg')), makeProfile()],
    [
      'data:image/png;base64,iVBORw0KGgoAYQ==',
      'data:image/jpeg;base64,/9j/4GI=',
      { email: 'dana@acme.example', name: null, picture: 'account', account: null },
    ],
  );
});

test('the store in memory changes only what it is told', async () => {
  const store = new MemoryProfiles(makeProfile());
  await store.keep(makeEmail(), { picture: makePicture('b') });
  await store.keep(makeEmail(), { name: 'Dana R' });
  assert.deepEqual(await store.all(), [makeProfile({ name: 'Dana R', picture: { version: 'b' } })]);
  await store.keep(makeEmail(), { picture: 'none' });
  assert.deepEqual(
    [await store.all(), await store.picture(makeEmail())],
    [[makeProfile({ name: 'Dana R', picture: 'none' })], null],
  );
});
