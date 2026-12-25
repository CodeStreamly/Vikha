// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a copy with its own Google client keeps of a sign-in, decided at its door: nothing at all of someone it does
 * not admit, so a stranger never holds a member's address, and of two accounts with one address only the first.
 *
 * @remarks
 * Google is in memory (`test/ownSignIn.ts`); the copies are in memory too (`test/copying.ts`), Dana on the team of the
 * kept one. The clock stands at 15 Jan 2027.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { Finished } from '../../src/application/signInPorts.ts';
import { CountingSecrets } from '../access.ts';
import { makeNewcomer, openCopy, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeClaims, makeGoogle, MemoryProvider, MemorySessions, stopTheClock } from '../ownSignIn.ts';
import { makeAnswer, makeProof, makeStrangerEmail } from '../signingIn.ts';

stopTheClock();

/** What comes of this person signing in to this copy, over the sessions it keeps. */
function finishedAs(
  claims: Parameters<typeof makeClaims>[0],
  { door }: MemoryCopy,
  sessions: MemorySessions,
): Promise<Finished> {
  const { google } = makeGoogle(new MemoryProvider(makeClaims(claims)), { sessions });
  return new SignInService(google, new CountingSecrets(), door).finish(makeAnswer(), makeProof());
}

test('nothing is kept of a stranger refused at the door: no session, and their address is still free', async () => {
  const sessions = new MemorySessions();
  const refused = await finishedAs({ sub: 'sub-omar', email: makeStrangerEmail() }, await openKeptCopy(), sessions);
  assert.deepEqual(
    [refused, sessions.kept.size, [...sessions.accounts]],
    [{ ok: false, reason: 'omar@elsewhere.example may not sign in to this copy; ask its owner to add you' }, 0, []],
  );
});

test('an address a stranger came with before its owner was added is still the member’s to sign in with', async () => {
  const [copy, sessions] = [await openKeptCopy(), new MemorySessions()];
  await finishedAs({ sub: 'sub-first', email: makeStrangerEmail() }, copy, sessions);
  copy.belonging.theirs.set(makeStrangerEmail(), ['lumen-1']);
  const member = await finishedAs({ sub: 'sub-omar', email: makeStrangerEmail() }, copy, sessions);
  assert.deepEqual([member.ok, [...sessions.accounts]], [true, [['omar@elsewhere.example', 'sub-omar']]]);
});

test('of two accounts that come with one address at once, one gets in and the other keeps nothing', async () => {
  const [copy, sessions] = [await openKeptCopy(), new MemorySessions()];
  const finished = await Promise.all([
    finishedAs({ sub: 'sub-dana' }, copy, sessions),
    finishedAs({ sub: 'sub-other' }, copy, sessions),
  ]);
  assert.deepEqual([finished.filter((one) => one.ok).length, sessions.accounts.size, sessions.begun], [1, 1, 1]);
});

test('the first person into an empty copy gets their session; the next, off the team of the one they made, none', async () => {
  const [copy, sessions] = [await openCopy(), new MemorySessions()];
  const first = await finishedAs({}, copy, sessions);
  const isMade = await copy.copy.welcome(makeNewcomer({ email: makeEmail() }));
  const next = await finishedAs({ sub: 'sub-omar', email: makeStrangerEmail() }, copy, sessions);
  assert.deepEqual([first.ok, isMade, next.ok, [...sessions.accounts.values()]], [true, true, false, ['sub-dana']]);
});

test('an address known as another account’s makes no workspace in an empty copy', async () => {
  const [copy, sessions] = [await openCopy(), new MemorySessions()];
  sessions.accounts.set(makeEmail(), 'sub-other');
  const refused = await finishedAs({}, copy, sessions);
  assert.deepEqual([refused.ok, copy.copy.isEmpty()], [false, true]);
});
