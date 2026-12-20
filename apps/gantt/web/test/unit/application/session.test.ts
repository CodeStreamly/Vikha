// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who uses the page: the session read (a failure reported, the page going on without sign-in), when the sign-in
 * screen is shown instead of the plan, and signing out.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mustSignIn, readSession, signOut, type SessionSource } from '../../../src/application/session.ts';
import { reporter } from '../../fixtures.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** A server whose session read and sign-out answer these (an Error is a refusal), the sign-outs counted. */
function sessions(read: Awaited<ReturnType<SessionSource['read']>> | Error, out: Error | null = null) {
  const done: string[] = [];
  const source: SessionSource = {
    read: () => (read instanceof Error ? Promise.reject(read) : Promise.resolve(read)),
    signOut: () => {
      done.push('signed out');
      return out === null ? Promise.resolve() : Promise.reject(out);
    },
  };
  return { source, done };
}

void test('the session is what the server says', async () => {
  const session = { person: makeSignedInPerson(), ways: ['google'], names: [] };
  const heard = reporter();
  assert.deepEqual(await readSession(sessions(session).source, heard), session);
  assert.deepEqual(heard.reports, []);
});

void test('a session that cannot be read is reported, and the page goes on as a copy with no sign-in', async () => {
  const heard = reporter();
  const read = await readSession(sessions(new Error('HTTP 502')).source, heard);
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

void test('signing out ends the session at the server, then reloads the page', async () => {
  const s = sessions({ person: makeSignedInPerson(), ways: ['google'], names: [] });
  const heard = reporter();
  await signOut(s.source, heard, () => s.done.push('reloaded'));
  assert.deepEqual([s.done, heard.reports], [['signed out', 'reloaded'], []]);
});

void test('a refused sign-out is reported and the page stays as it is', async () => {
  const s = sessions(
    { person: makeSignedInPerson(), ways: ['google'], names: [] },
    new Error('Signing out failed: HTTP 500'),
  );
  const heard = reporter();
  await signOut(s.source, heard, () => s.done.push('reloaded'));
  assert.deepEqual(
    [s.done, heard.reports],
    [['signed out'], [['Signing out failed: HTTP 500', { action: 'sign out' }]]],
  );
});
