// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sign-in as the environment sets it up: none without a sign-in server, else the ways it names, the browser sent to
 * the address the browser reaches.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'vitest';
import {
  accountsOver,
  membersOf,
  signInAuth,
  signInFor,
  signInNowOf,
  signInSetupFor,
  teamOver,
} from '../../src/copySignIn.ts';
import type { Door } from '../../src/application/signInPorts.ts';
import { SignInSetup } from '../../src/application/signInSetup.ts';
import { openKeptCopy } from '../copying.ts';
import { logged } from '../logging.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeCopyClient } from '../ownSignIn.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { folder, KeptReports } from '../serving.ts';
import { openDatabase } from '../servingEmpty.ts';
import { openSettingUp } from '../signInClients.ts';
import { MemoryIdentities } from '../signingIn.ts';

/** The door of a copy holding a workspace with the fixtures' team. */
async function door(): Promise<Door> {
  return (await openKeptCopy()).door;
}

test('a copy whose environment names no sign-in server has no sign-in', async () => {
  assert.equal(signInFor({ VIKHA_SIGN_IN_WAYS: 'google' }, await door()), null);
});

test('a copy with no sign-in server signs in with its own client; one whose environment names a server, with that', async () => {
  const own = new MemoryIdentities();
  const env = { VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1', VIKHA_SIGN_IN_WAYS: 'apple' };
  const [byOwn, byServer] = [signInFor({}, await door(), own), signInFor(env, await door(), own)];
  assert.deepEqual([byOwn?.ways(), byServer?.ways()], [['google'], ['apple']]);
});

test('the copy’s own client is set up in Settings and lets calendars in, unless a sign-in server signs people in', async () => {
  const { own } = await openSettingUp(makeCopyClient());
  const [db, reporter] = [openDatabase(() => undefined), new KeptReports()];
  const kept = { VIKHA_KEY_FILE: join(folder(), 'workspace.key') };
  const byServer = { ...kept, VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1' };
  const [setup, none] = [kept, byServer].map((env) => signInSetupFor(env, db, { own, reporter }));
  assert.deepEqual([setup instanceof SignInSetup, none], [true, null]);
  assert.deepEqual([accountsOver(kept, own)()?.client, accountsOver(byServer, own)()], ['client-1', null]);
});

test('the ways are the comma-separated providers named, blanks dropped', async () => {
  const signIn = signInFor(
    { VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1', VIKHA_SIGN_IN_WAYS: 'google, apple,' },
    await door(),
  );
  assert.deepEqual(signIn?.ways(), ['google', 'apple']);
});

test('a sign-in starts at the address the browser reaches, whatever this server reaches it at', async () => {
  const env = {
    VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1',
    VIKHA_SIGN_IN_SERVER_URL: 'http://host.docker.internal:63221/auth/v1',
    VIKHA_SIGN_IN_WAYS: 'google',
  };
  const url = signInFor(env, await door())?.begin('google', 'https://vikha.local/auth/back')?.url ?? '';
  assert.equal(url.split('?')[0], 'http://127.0.0.1:63221/auth/v1/authorize');
});

test('this server reaches the sign-in server where the browser does, unless told another address, with the key given', () => {
  const env = { VIKHA_SIGN_IN_URL: 'http://127.0.0.1:63221/auth/v1', VIKHA_SIGN_IN_WAYS: 'google' };
  const inside = { ...env, VIKHA_SIGN_IN_SERVER_URL: 'http://auth.internal/auth/v1', VIKHA_SIGN_IN_KEY: 'anon-key' };
  assert.deepEqual(
    [signInAuth(env), signInAuth(inside)],
    [
      {
        browser: 'http://127.0.0.1:63221/auth/v1',
        server: 'http://127.0.0.1:63221/auth/v1',
        key: '',
        ways: ['google'],
      },
      {
        browser: 'http://127.0.0.1:63221/auth/v1',
        server: 'http://auth.internal/auth/v1',
        key: 'anon-key',
        ways: ['google'],
      },
    ],
  );
});

test('AC5: whom the copy’s sign-in lets in is its own client’s now, and nobody once it is gone or its secret is lost', async () => {
  const company = { kind: 'company', domain: 'acme.example' } as const;
  const { own } = await openSettingUp(makeCopyClient());
  const lost = await openSettingUp(makeCopyClient({ secret: () => null }));
  const now = signInNowOf({ ALLOWED_HOSTS: 'vikha.local,*.vikha.local' }, own);
  const before = now();
  await own.remove();
  assert.deepEqual(
    [before, now(), signInNowOf({}, lost.own)()],
    [
      { isOnOwnMachine: true, audience: company },
      { isOnOwnMachine: true, audience: null },
      { isOnOwnMachine: true, audience: null },
    ],
  );
});

test('a sign-in server that signs in with Google lets anyone in, one that does not nobody; a public name is a server', async () => {
  const { own } = await openSettingUp(makeCopyClient());
  const url = 'http://127.0.0.1:63221/auth/v1';
  const [google, apple] = ['apple,google', 'apple'].map((ways) =>
    signInNowOf({ VIKHA_SIGN_IN_URL: url, VIKHA_SIGN_IN_WAYS: ways }, own)(),
  );
  const hosted = signInNowOf({ ALLOWED_HOSTS: 'vikha.local,vikha.acme.example' }, own)();
  assert.deepEqual([google?.audience, apple?.audience, hosted.isOnOwnMachine], [{ kind: 'anyone' }, null, false]);
});

/** A role as the database holds it, which opens a kind of data this version does not know. */
function makeUnknownRow(): Readonly<Record<string, unknown>> {
  const can = { wages: { do: ['see'], whose: 'all' } };
  return { key: 'R-1', name: 'Analyst', can, is_client: false, made_from: null };
}

test('what a role kept in the database opens and this version does not know is told in the log', async () => {
  const { db } = scriptedDatabase(() => [makeUnknownRow()]);
  const [roles, lines] = await logged(() => membersOf(db).roles.kept('acme'));
  assert.deepEqual(
    [roles.map(({ can }) => can), lines.map(({ level, message }) => [level, message])],
    [[{}], [['warn', 'the role R-1 opens what is not known here: wages']]],
  );
});

test('a plan the rights cannot be read from is reported where the copy reports its errors', async () => {
  const { copy, own } = { ...(await openKeptCopy()), ...(await openSettingUp(makeCopyClient())) };
  const [reporter, away] = [new KeptReports(), new Error('The tracker is away')];
  Object.assign(copy.parts().plans, { ground: () => Promise.reject(away) });
  await teamOver({}, { own, reporter }, new MemoryMembers())(copy).space();
  assert.deepEqual(
    reporter.reports.map(([error]) => error),
    [away],
  );
});
