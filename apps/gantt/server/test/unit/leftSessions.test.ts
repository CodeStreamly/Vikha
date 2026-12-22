// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A session the browser keeps no more ends on each of the servers a copy may sign its people in with: Supabase Auth,
 * and the copy's own over its Google client; also one whose access token has run out, by a renewed one.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { Identities } from '../../src/application/ports.ts';
import { SupabaseIdentities } from '../../src/infrastructure/supabase/identities.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { answer } from '../http.ts';
import { makeGoogle, NOW, stopTheClock } from '../ownSignIn.ts';
import { anyone, makeAnswer, makeAuthUser, makeProof, makeSession } from '../signingIn.ts';

stopTheClock();

/** Signing in over this server, into a copy in memory. */
async function over(identities: Identities): Promise<SignInService> {
  return new SignInService(identities, new CountingSecrets(), (await openKeptCopy()).door);
}

/** What Supabase Auth is asked to end `access-1`, when it takes this access token as live. */
async function askedOfSupabase(live: string): Promise<string[]> {
  const asked: string[] = [];
  const send = ({ url, headers }: HttpRequest): Promise<HttpAnswer> => {
    const [path, bearer] = [url.slice('http://auth.internal'.length), headers?.['Authorization'] ?? 'none'];
    asked.push(`${path} ${bearer}`);
    if (path.startsWith('/token')) return Promise.resolve(answer({ access_token: 'access-2', refresh_token: 'r-2' }));
    if (bearer !== `Bearer ${live}`) return Promise.resolve(answer({ msg: 'invalid JWT' }, 403));
    return Promise.resolve(path === '/user' ? answer(makeAuthUser()) : answer('', 204));
  };
  const auth = { browser: 'http://auth.internal', server: 'http://auth.internal', key: 'anon-key', ways: ['google'] };
  await (await over(new SupabaseIdentities(auth, send))).endLeft(makeSession());
  return asked;
}

test('Supabase Auth ends the session by its access token, and by a renewed one once that has run out', async () => {
  assert.deepEqual(
    [await askedOfSupabase('access-1'), await askedOfSupabase('access-2')],
    [
      ['/user Bearer access-1', '/logout?scope=local Bearer access-1'],
      ['/user Bearer access-1', '/token?grant_type=refresh_token none', '/logout?scope=local Bearer access-2'],
    ],
  );
});

test("a session of the copy's own ends the day it began, and days after it was last used", async () => {
  const { google, sessions, moment } = makeGoogle();
  const signIn = await over(google);
  const session = makeSession({ access: 'secret-1', refresh: 'secret-1' });
  await google.exchange(makeAnswer(), makeProof(), anyone);
  await signIn.endLeft(session);
  const sameDay = sessions.kept.size;
  await google.exchange(makeAnswer(), makeProof(), anyone);
  const again = sessions.kept.size;
  moment.at = NOW + 172_800;
  await signIn.endLeft(makeSession({ access: 'secret-2', refresh: 'secret-2' }));
  assert.deepEqual([sameDay, again, sessions.kept.size], [0, 1, 0]);
});
