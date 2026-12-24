// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The viewer's own name and photo saved (#393, #434): as they are, and a photo taken away put back until the page is left. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceOf, ProfileKeeper, type ProfileChange, type ProfileStore } from '../../../src/application/profile.ts';

/** The photo Dana put in. */
const PHOTO = 'data:image/png;base64,iVBORw0KGgoA';

/** Where the plan says it is. */
const ADDRESS = '/api/people/dev-1/picture?v=a';

/** The account's photo. */
const ACCOUNT = 'https://photos.example/dana.png';

/** A store holding this photo, which a change without it drops; what it is told goes to `told`. */
function makeStore(photo: `data:${string}` | null = PHOTO): ProfileStore & { readonly told: ProfileChange[] } {
  const told: ProfileChange[] = [];
  let held = photo;
  return {
    told,
    picture: () => Promise.resolve(held),
    keep: (_person, change) => {
      told.push(change);
      if ('picture' in change) held = null;
      return Promise.resolve();
    },
  };
}

void test('AC4: a name and a photo just cut go to the store as they are', async () => {
  const store = makeStore();
  const keeper = new ProfileKeeper(store);
  await keeper.save('dev-1', { name: 'Dana Rivers' });
  await keeper.save('dev-1', { picture: PHOTO });
  assert.deepEqual(store.told, [{ name: 'Dana Rivers' }, { picture: PHOTO }]);
});

void test('AC6: a photo taken away is put back as the picture it was, though the page knew only its address', async () => {
  const store = makeStore();
  const keeper = new ProfileKeeper(store);
  await keeper.save('dev-1', { picture: null });
  await keeper.save('dev-1', { picture: ADDRESS });
  assert.deepEqual(store.told, [{ picture: null }, { picture: PHOTO }]);
});

void test('AC6: the account’s photo taken away is put back as the account’s', async () => {
  const store = makeStore(null);
  const keeper = new ProfileKeeper(store);
  await keeper.save('dev-1', { picture: null });
  await keeper.save('dev-1', { picture: ACCOUNT });
  assert.deepEqual(store.told, [{ picture: null }, { picture: 'account' }]);
});

void test('#393 AC1: asked the first time, the account’s photo left as it is stays the account’s, one taken away is none', () => {
  const said = [
    faceOf({ name: 'Dana', picture: ACCOUNT }, ACCOUNT),
    faceOf({ name: 'Dana', picture: PHOTO }, ACCOUNT),
    faceOf({ name: 'Dana', picture: null }, ACCOUNT),
    faceOf({ name: 'Dana', picture: null }, null),
  ];
  assert.deepEqual(
    said.map(({ picture }) => picture),
    ['account', PHOTO, null, 'account'],
  );
});

void test('AC9: a photo that could not be read to be put back is not taken away, and why is said', async () => {
  const store = { ...makeStore(), picture: () => Promise.reject(new Error('offline')) };
  await assert.rejects(new ProfileKeeper(store).save('dev-1', { picture: null }), { message: 'offline' });
  assert.deepEqual(store.told, []);
});
