// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The copy's owner in `GET /api/session`: who is told they are not one, and who of them makes workspaces there. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PageSession } from '../../src/application/session.ts';
import { httpSession } from '../../src/infrastructure/httpSession.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';
import { makeSignedInPerson } from '../signingIn.ts';

/** The session read from an answer with this status and body, where an account signs in. */
function answered(status: number, body: object): Promise<PageSession> {
  return httpSession(fakeServer(status, { ways: ['google'], ...body }).fetchFn).read();
}

void test('whoever is not the copy’s owner is read as told so, in a workspace or in none', async () => {
  const person = makeSignedInPerson();
  const inNone = { reason: 'no-workspace', account: { name: 'Omar', email: makeEmail('omar') }, add: false };
  assert.deepEqual(
    [
      (await answered(200, { person, copyOwner: false })).isCopyOwner,
      (await answered(403, { ...inNone, copyOwner: false })).isCopyOwner,
    ],
    [false, false],
  );
});

void test('an answer that says nothing of the copy’s owner, or not plainly, is read as saying nothing', async () => {
  const person = makeSignedInPerson();
  const said = await Promise.all(
    [{}, { copyOwner: true }, { copyOwner: null }, { copyOwner: 'false' }, { copyOwner: 0 }].map((owner) =>
      answered(200, { person, ...owner }),
    ),
  );
  assert.deepEqual(
    said.map((session) => 'isCopyOwner' in session),
    [false, false, false, false, false],
  );
});

void test('#394 AC7: whoever is not the copy’s owner but makes workspaces there is read so, only when plainly told', async () => {
  const person = makeSignedInPerson();
  const adds = [{ add: true }, { add: 'true' }, { add: false }, {}];
  const [told, owners] = await Promise.all(
    [{ copyOwner: false }, {}].map((owner) =>
      Promise.all(adds.map((add) => answered(200, { person, ...owner, ...add }))),
    ),
  );
  assert.deepEqual(
    [told, owners].map((sessions) => sessions?.map(({ canMakeWorkspaces }) => canMakeWorkspaces)),
    [
      [true, undefined, undefined, undefined],
      [undefined, undefined, undefined, undefined],
    ],
  );
});
