// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of letting AI clients in (`test/factories.ts`, a caller's in `test/agent.ts`): each one's defaults written out, a fresh object on
 * every call, an override that changes only its field, and the PKCE shapes the domain accepts.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import { isChallenge, isVerifier, redirectProblem } from '../../src/domain/access.ts';
import { makeCaller } from '../agent.ts';
import {
  makeAuthorizationAsk,
  makeGrant,
  makeGrantPerson,
  makeIssuedCode,
  makeRegistration,
  makeTokenAsk,
} from '../factories.ts';

test('a registration is the Acme Agent with one callback on its own machine, which the domain lets it register', () => {
  const registration = makeRegistration();
  assert.deepEqual(
    [registration, redirectProblem(registration.redirectUris[0] ?? '')],
    [{ name: 'Acme Agent', redirectUris: ['http://localhost:4100/callback'] }, null],
  );
});

test('an authorization ask is the first client asking for a code with an S256 challenge of the PKCE shape', () => {
  const ask = makeAuthorizationAsk();
  assert.deepEqual(
    [ask, isChallenge(ask.challenge ?? '')],
    [
      {
        responseType: 'code',
        clientId: 'client-1',
        redirectUri: 'http://localhost:4100/callback',
        challenge: 'c'.repeat(43),
        challengeMethod: 'S256',
        state: 'state-1',
        resource: 'https://vikha.acme.example/mcp',
      },
      true,
    ],
  );
});

test('a token ask exchanges the first code with a verifier of the PKCE shape', () => {
  const ask = makeTokenAsk();
  assert.deepEqual(
    [ask, isVerifier(ask.verifier ?? '')],
    [
      {
        clientId: 'client-1',
        code: 'secret-1',
        redirectUri: 'http://localhost:4100/callback',
        verifier: `${'c'.repeat(43)}-verifier`,
        resource: 'https://vikha.acme.example/mcp',
      },
      true,
    ],
  );
});

test('an issued code is read only, kept as a SHA-256 in hex, for five minutes from the stopped clock, by nobody', () => {
  assert.deepEqual(makeIssuedCode(), {
    digest: 'a'.repeat(64),
    client: 'client-1',
    redirectUri: 'http://localhost:4100/callback',
    challenge: 'c'.repeat(43),
    resource: 'https://vikha.acme.example/mcp',
    rights: 'read',
    expiresAt: 1_800_000_300,
    person: null,
  });
});

test("a grant is the first client's, read only, on the copy's MCP entry, started at the stopped clock, by nobody", () => {
  assert.deepEqual(
    [makeGrant(), makeGrant() === makeGrant(), makeGrant({ rights: 'propose' })],
    [
      {
        id: 'client-2',
        client: 'client-1',
        rights: 'read',
        resource: 'https://vikha.acme.example/mcp',
        connectedAt: 1_800_000_000,
        person: null,
      },
      false,
      { ...makeGrant(), rights: 'propose' },
    ],
  );
});

test('each access factory makes a fresh object, and an override changes only its own field', () => {
  const [first, second] = [makeRegistration(), makeRegistration()];
  assert.deepEqual(
    [first === second, first.redirectUris === second.redirectUris, makeTokenAsk({ code: 'secret-9' })],
    [false, false, { ...makeTokenAsk(), code: 'secret-9' }],
  );
});

test('the person who allowed a client is Dana by her email and name, fresh each call, a field overridden alone', () => {
  assert.deepEqual(
    [makeGrantPerson(), makeGrantPerson() === makeGrantPerson(), makeGrantPerson({ name: 'Dana Reyes' })],
    [{ email: 'dana@acme.example', name: 'Dana' }, false, { email: 'dana@acme.example', name: 'Dana Reyes' }],
  );
});

test('a caller holds the key of the copy’s first workspace as its owner, unless a test changes a field', async () => {
  const { ownsCopy, entry, ...rest } = makeCaller();
  assert.deepEqual(
    [await ownsCopy(), entry.href, rest],
    [
      true,
      'http://127.0.0.1/mcp',
      { mayPropose: true, isOwner: true, canReachCopy: true, access: ROLE_TEMPLATES.owner, person: null },
    ],
  );
  assert.deepEqual([makeCaller({ canReachCopy: false }).canReachCopy, makeCaller().entry === entry], [false, false]);
});
