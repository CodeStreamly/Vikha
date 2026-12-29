// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in tests' data, written out once, fresh on every call: the session answers, a begun sign-in and its answer,
 * and a copy's own client with what its provider says of Dana.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { makeClaims, makeCopyClient, makeOwnParts, makeReturns, makeSessionPerson } from '../ownSignIn.ts';
import { makeAnswer, makeOwnerSession, makePersonNamed, makeProof, makeViewerNamed } from '../signingIn.ts';
import { makeOmar } from '../waiting.ts';

/** Dana as a session shows her, and what it says an owner may do. */
const [DANA, OWNERS] = [
  { name: 'Dana', email: makeEmail(), picture: null },
  { ...{ role: 'owner', access: {}, state: 'active' }, ...{ word: 'owner', roles: [], except: [] } },
];

test("the owner's session is Dana's, both ways offered, the copy not empty, no names; fresh on every call", () => {
  assert.deepEqual(
    [makeOwnerSession(), makeOwnerSession() === makeOwnerSession()],
    [
      [
        200,
        {
          person: { ...DANA, member: 'dev-1', role: 'owner', rights: OWNERS, roles: [], newProjects: true },
          ways: ['google', 'name'],
          empty: false,
          names: [],
        },
      ],
      false,
    ],
  );
});

test('Omar’s account is his own, vouched for by Google; an override changes only its field; fresh each call', () => {
  assert.deepEqual(makeOmar(), {
    ...{ id: 'person-2', email: 'omar@acme.example', name: 'Omar', picture: null, emailVerified: true },
    ...{ domain: null, ways: ['google'] },
  });
  assert.deepEqual(makeOmar({ emailVerified: false }), { ...makeOmar(), emailVerified: false });
  assert.notEqual(makeOmar(), makeOmar());
});

test('the person named is Dana (dev-1), the owner, who makes projects, no photo; an override changes its field; fresh each call', () => {
  assert.deepEqual(
    [makePersonNamed(), makePersonNamed({ role: 'member' })['role'], makePersonNamed() === makePersonNamed()],
    [{ ...makeViewerNamed(), rights: OWNERS, roles: [], newProjects: true }, 'member', false],
  );
});

test('a workspace knows Dana as dev-1, its owner, no photo; an override changes its field; fresh each call', () => {
  assert.deepEqual(
    [makeViewerNamed(), makeViewerNamed({ role: 'member' })['role'], makeViewerNamed() === makeViewerNamed()],
    [{ ...DANA, member: 'dev-1', role: 'owner' }, 'member', false],
  );
});

test('an answer brings code-1 with its proof’s state; an override changes only its field; fresh each call', () => {
  assert.deepEqual(
    [makeAnswer(), makeProof(), makeAnswer({ state: '' }), makeProof({ nonce: 'n' }).state],
    [
      { code: 'code-1', state: 'secret-2', back: 'https://vikha.local/auth/back' },
      { verifier: 'secret-1', state: 'secret-2', nonce: 'secret-3' },
      { code: 'code-1', state: '', back: 'https://vikha.local/auth/back' },
      'secret-2',
    ],
  );
  assert.notEqual(makeAnswer(), makeAnswer());
});

test("the copy's own client is Acme's, set and tried by Dana, its secret apart from what is written out", () => {
  const client = makeCopyClient();
  const at = '2027-01-15T08:00:00Z';
  const written = {
    ...{ id: 'client-1', audience: { kind: 'company', domain: 'acme.example' } },
    ...{ set: { by: 'Dana', at }, tested: { name: 'Dana Reyes', email: makeEmail(), at } },
  };
  assert.deepEqual(
    [JSON.parse(JSON.stringify(client)), client.secret(), makeCopyClient({ id: 'client-2' }).id],
    [written, 'client-secret-1', 'client-2'],
  );
});

test('the provider signs for client-1 what a session keeps of Dana, for an hour; an override changes its field', () => {
  assert.deepEqual(
    [makeClaims(), makeSessionPerson(), makeClaims({ aud: 'client-9' }).sub, makeSessionPerson({ name: 'D' }).id],
    [
      {
        iss: 'https://accounts.google.com',
        aud: 'client-1',
        nonce: 'secret-3',
        iat: 1_800_000_000,
        exp: 1_800_003_600,
        sub: 'sub-dana',
        email: 'dana@acme.example',
        email_verified: true,
        hd: 'acme.example',
        name: 'Dana Reyes',
        picture: 'https://photos.acme.example/dana.png',
      },
      {
        id: 'sub-dana',
        email: 'dana@acme.example',
        name: 'Dana Reyes',
        picture: 'https://photos.acme.example/dana.png',
        domain: 'acme.example',
      },
      'sub-dana',
      'sub-dana',
    ],
  );
});

test('the answers are a local copy’s at port 63300, opened at vikha.local; its parts are fresh each call', () => {
  const back = 'https://vikha.local/auth/back';
  assert.deepEqual(
    [
      makeReturns().registered(),
      makeReturns().backOf(makeReturns().state('secret-2', back)),
      makeOwnParts().sessions === makeOwnParts().sessions,
    ],
    ['http://127.0.0.1:63300/auth/back', back, false],
  );
});
