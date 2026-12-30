// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who uses the page: the session read (a failure reported, the page going on without sign-in), when the sign-in
 * screen is shown instead of the plan, and signing out.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canManageCopy,
  makesWorkspaces,
  mustSignIn,
  readSession,
  type SessionSource,
} from '../../../src/application/session.ts';
import { reporter } from '../../fixtures.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** A server whose session read answers this; an Error is a refusal. */
function sessions(read: Awaited<ReturnType<SessionSource['read']>> | Error): SessionSource {
  return {
    read: () => (read instanceof Error ? Promise.reject(read) : Promise.resolve(read)),
    signOut: () => Promise.reject(new Error('unused')),
  };
}

void test('the session is what the server says', async () => {
  const session = { person: makeSignedInPerson(), ways: ['google'], names: [] };
  const heard = reporter();
  assert.deepEqual(await readSession(sessions(session), heard), session);
  assert.deepEqual(heard.reports, []);
});

void test('a session that cannot be read is reported, and the page goes on as a copy with no sign-in', async () => {
  const heard = reporter();
  const read = await readSession(sessions(new Error('HTTP 502')), heard);
  assert.deepEqual(
    [read, heard.reports],
    [{ person: null, ways: [], names: [] }, [['HTTP 502', { action: 'read the session' }]]],
  );
});

void test('the sign-in screen is shown only when nobody is signed in and the copy offers a way', () => {
  assert.deepEqual(
    [
      mustSignIn({ person: null, ways: ['google'], names: [] }),
      mustSignIn({ person: null, ways: [], names: [] }),
      mustSignIn({ person: makeSignedInPerson(), ways: ['google'], names: [] }),
    ],
    [true, false, false],
  );
});

void test('#394 AC7: whoever makes workspaces in a copy not their own still manages nothing of the copy itself', () => {
  const sessions = [{}, { isCopyOwner: false }, { isCopyOwner: false, canMakeWorkspaces: true }] as const;
  assert.deepEqual(
    sessions.map((session) => [canManageCopy(session), makesWorkspaces(session)]),
    [
      [true, true],
      [false, false],
      [false, true],
    ],
  );
});
