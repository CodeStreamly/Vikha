// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a copy's sign-up is open (#394) and whom it is owned by: what its environment says, what it does not know
 * stopping the start, and that the way in the server makes asks both beside whether the copy holds a workspace.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { doorOf } from '../../src/application/signInDoor.ts';
import { isSignUpOpen, namedOwnerOf } from '../../src/copySignIn.ts';
import { openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { serveEmpty } from '../servingEmpty.ts';
import { makeAnswer, makeProof, makeSignedIn, MemoryIdentities, NOBODY } from '../signingIn.ts';

/** A copy with its sign-up open, or not; and one that holds no workspace, or some. */
const COPIES = [
  { isSignUpOpen: false, holdsNone: false },
  { isSignUpOpen: false, holdsNone: true },
  { isSignUpOpen: true, holdsNone: false },
  { isSignUpOpen: true, holdsNone: true },
];

/** Whether a stranger's account comes in, on such a copy as the server serves it. */
async function isStrangerIn(copy: (typeof COPIES)[number]): Promise<boolean | undefined> {
  const { signing, again } = await serveEmpty(copy);
  vi.spyOn(signing.own, 'identities').mockReturnValue(new MemoryIdentities(makeSignedIn()));
  const finished = await again().signIn?.finish(makeAnswer(), makeProof());
  return finished?.ok;
}

test('AC7: a copy lets in only whom a workspace invited, until its environment says its sign-up is open', () => {
  const said = [{}, { VIKHA_SIGN_UP: '' }, { VIKHA_SIGN_UP: 'invited' }, { VIKHA_SIGN_UP: 'open' }];
  assert.deepEqual(said.map(isSignUpOpen), [false, false, false, true]);
});

test.each(['Open', 'yes', 'true', 'opened', 'invite'])('AC7: «%s» stops the start, naming the two words', (word) => {
  assert.throws(() => isSignUpOpen({ VIKHA_SIGN_UP: word }), {
    name: 'RangeError',
    message: `VIKHA_SIGN_UP is open or invited, not ${word}`,
  });
});

test('AC7: the door is open where the sign-up is, or while the copy holds no workspace', async () => {
  const { copy } = await openCopy();
  const doors = COPIES.map(({ isSignUpOpen: isOpen, holdsNone }) =>
    doorOf(copy, { ...NOBODY, isSignUpOpen: isOpen, holdsNone: () => Promise.resolve(holdsNone) }),
  );
  assert.deepEqual(await Promise.all(doors.map((door) => door.isOpen())), [false, true, true, true]);
});

test('AC7: the server’s own sign-in lets a stranger in just there', async () => {
  assert.deepEqual(await Promise.all(COPIES.map(isStrangerIn)), [false, true, true, true]);
});

test('the copy’s owner is the account its environment names, in lower case; nobody unless it does', () => {
  const said = ['', ' ', ` ${makeEmail('Dana').toUpperCase()} `].map((named) => ({ VIKHA_COPY_OWNER: named }));
  assert.deepEqual([{}, ...said].map(namedOwnerOf), [null, null, null, makeEmail('dana')]);
});

test('what is no address stops the start, and is not repeated', () => {
  assert.throws(() => namedOwnerOf({ VIKHA_COPY_OWNER: 'Dana' }), {
    name: 'RangeError',
    message: 'VIKHA_COPY_OWNER is an email address',
  });
});

test('AC7: an open sign-up that names no owner stops the start; with one it does not', () => {
  const open = { VIKHA_SIGN_UP: 'open' };
  const message = 'VIKHA_SIGN_UP=open needs VIKHA_COPY_OWNER, the owner’s email';
  assert.throws(() => namedOwnerOf(open), { message });
  assert.equal(namedOwnerOf({ ...open, VIKHA_COPY_OWNER: makeEmail('dana') }), makeEmail('dana'));
});

test('a copy whose owner is named is not open while it holds no workspace: the owner alone comes in', async () => {
  const { copy } = await openCopy();
  const door = doorOf(copy, { ...NOBODY, namedOwner: makeEmail('dana'), holdsNone: () => Promise.resolve(true) });
  const invited = await Promise.all([makeEmail('Dana'), makeEmail('omar')].map((email) => door.isInvited(email)));
  assert.deepEqual([await door.isOpen(), invited], [false, [true, false]]);
});
