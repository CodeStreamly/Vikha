// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A client registers, asks to be let in, and the person allows or cancels: what is kept, where the person is sent back,
 * and every request refused: to the client for the person who let it in, else to whoever sent it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { cancelled, type Requester } from '../../src/application/access.ts';
import type { Grant } from '../../src/domain/access.ts';
import { makeAccess, makeCodePlace, refusalOf, registered } from '../access.ts';
import {
  CALLBACK,
  makeAuthorizationAsk,
  makeEmail,
  makeGrant,
  makeGrantPerson,
  makeIssuedCode,
  makeRegistration,
  RESOURCE,
} from '../factories.ts';
import type { MemoryAccess } from '../memoryAccess.ts';

/** The refusal the promise rejects with, as its code, its description and its way back. */
async function refusedAs(promise: Promise<unknown>): Promise<[string, string, string | null]> {
  const refused = await refusalOf(promise);
  return [refused.code, refused.message, refused.back];
}

/** Keep the first client let in as this grant says, by nobody and standing unless it says otherwise. */
function letIn(store: MemoryAccess, grant: Partial<Grant & { readonly isRevoked: boolean }>): void {
  store.grants.set('grant-1', { ...makeGrant(), isRevoked: false, lastUsedAt: null, ...grant });
}

test('a client that registers is kept with a new id, its name trimmed and its redirect URIs', async () => {
  const { access, store } = makeAccess();
  const client = await access.register(makeRegistration({ name: '  Acme Agent ' }));
  assert.deepEqual(
    [client, store.clients.get('client-1')],
    [
      { id: 'client-1', name: 'Acme Agent', redirectUris: [CALLBACK] },
      { id: 'client-1', name: 'Acme Agent', redirectUris: [CALLBACK] },
    ],
  );
});

test('a client that gives no name is shown as an MCP client', async () => {
  const { access } = makeAccess();
  assert.equal((await access.register(makeRegistration({ name: ' ' }))).name, 'An MCP client');
});

test.each([
  [[], 'Between 1 and 10 redirect URIs'],
  [Array.from({ length: 11 }, (_, n) => `http://localhost:${String(4000 + n)}/cb`), 'Between 1 and 10 redirect URIs'],
  [
    [CALLBACK, 'http://agent.acme.example/cb'],
    'http://agent.acme.example/cb is neither HTTPS nor on the client’s own machine',
  ],
])('a registration with the redirect URIs %j is refused and keeps nothing', async (redirectUris, why) => {
  const { access, store } = makeAccess();
  const refusal = await refusedAs(access.register(makeRegistration({ redirectUris })));
  assert.deepEqual([refusal, store.clients.size], [['invalid_redirect_uri', why, null], 0]);
});

test('ten redirect URIs are the most a client may register', async () => {
  const { access } = makeAccess();
  const redirectUris = Array.from({ length: 10 }, (_, n) => `http://localhost:${String(4000 + n)}/cb`);
  assert.equal((await access.register(makeRegistration({ redirectUris }))).redirectUris.length, 10);
});

test('a sound request names the client, where it goes back, its challenge, the resource and the state', async () => {
  const { access } = await registered();
  const asked = await access.check(makeAuthorizationAsk({ resource: undefined, state: undefined }), RESOURCE);
  assert.deepEqual(asked, {
    client: { id: 'client-1', name: 'Acme Agent', redirectUris: [CALLBACK] },
    redirectUri: CALLBACK,
    challenge: 'c'.repeat(43),
    resource: RESOURCE,
    state: null,
  });
});

test('a loopback redirect on another port and the resource with a trailing slash are taken', async () => {
  const { access } = await registered();
  const ask = makeAuthorizationAsk({ redirectUri: 'http://localhost:61234/callback', resource: `${RESOURCE}/` });
  assert.equal((await access.check(ask, RESOURCE)).redirectUri, 'http://localhost:61234/callback');
});

test.each([
  [{ clientId: 'client-9' }, ['invalid_client', 'This client is not registered with the copy', null]],
  [{ clientId: undefined }, ['invalid_client', 'This client is not registered with the copy', null]],
  [
    { redirectUri: 'https://elsewhere.example/cb' },
    ['invalid_request', 'The redirect URI is not one the client registered', null],
  ],
  [{ redirectUri: undefined }, ['invalid_request', 'The redirect URI is not one the client registered', null]],
])('a request whose client or redirect URI is in doubt, %j, is refused to the person', async (over, refusal) => {
  const { access } = await registered();
  assert.deepEqual(await refusedAs(access.check(makeAuthorizationAsk(over), RESOURCE)), refusal);
});

test.each([
  [{ responseType: 'token' }, 'unsupported_response_type', 'Only+the+code+flow+is+offered'],
  [{ challengeMethod: 'plain' }, 'invalid_request', 'A+PKCE+challenge+with+the+method+S256+is+required'],
  [{ challengeMethod: undefined }, 'invalid_request', 'A+PKCE+challenge+with+the+method+S256+is+required'],
  [{ challenge: 'short' }, 'invalid_request', 'A+PKCE+challenge+with+the+method+S256+is+required'],
  [{ challenge: undefined }, 'invalid_request', 'A+PKCE+challenge+with+the+method+S256+is+required'],
  [
    { resource: 'https://other.acme.example/mcp' },
    'invalid_target',
    'The+resource+is+not+this+copy%E2%80%99s+MCP+entry',
  ],
])('AC3: a request %j is refused back to the client, with its state, for who let it in', async (over, code, words) => {
  const { access, store } = await registered();
  letIn(store, { person: makeGrantPerson() });
  const asking = (): Promise<Requester> => Promise.resolve({ email: makeEmail('Dana') });
  const refused = await refusedAs(access.check(makeAuthorizationAsk(over), RESOURCE, asking));
  const said = words.replaceAll('+', ' ').replace('%E2%80%99', '’');
  assert.deepEqual(refused, [code, said, `${CALLBACK}?error=${code}&error_description=${words}&state=state-1`]);
});

test.each([
  ['AC1: one the copy does not know', { person: makeGrantPerson() }, null],
  ['AC1: the same where nobody named let it in', { person: null }, null],
  ['AC2: one who let in another client', { client: 'client-2', person: makeGrantPerson() }, { email: makeEmail() }],
  [
    'AC2: one where somebody else let it in',
    { person: makeGrantPerson({ email: makeEmail('omar') }) },
    { email: makeEmail() },
  ],
  ['AC2: one where nobody named let it in', { person: null }, { email: makeEmail() }],
  ['AC2: one whose consent has ended', { person: makeGrantPerson(), isRevoked: true }, { email: makeEmail() }],
  ['AC2: whoever opens a copy that names nobody, of another client', { client: 'client-2' }, { email: null }],
  ['AC2: the same where somebody named let it in', { person: makeGrantPerson() }, { email: null }],
])('%s is told a wrong request’s refusal in place', async (_, grant, requester) => {
  const { access, store } = await registered();
  letIn(store, grant);
  const asked = access.check(makeAuthorizationAsk({ responseType: 'token' }), RESOURCE, () =>
    Promise.resolve(requester),
  );
  assert.deepEqual(await refusedAs(asked), ['unsupported_response_type', 'Only the code flow is offered', null]);
});

test('AC1: where it is not said who asks, a wrong request’s refusal is told in place', async () => {
  const { access, store } = await registered();
  letIn(store, { person: null });
  const ask = makeAuthorizationAsk({ responseType: 'token' });
  assert.equal((await refusalOf(access.check(ask, RESOURCE))).back, null);
});

test('AC3: on a copy that names nobody a wrong request goes back to a client let in', async () => {
  const { access, store } = await registered();
  letIn(store, { person: null });
  const ask = makeAuthorizationAsk({ responseType: 'token', state: undefined });
  const [, , back] = await refusedAs(access.check(ask, RESOURCE, () => Promise.resolve({ email: null })));
  assert.equal(back, `${CALLBACK}?error=unsupported_response_type&error_description=Only+the+code+flow+is+offered`);
});

test('AC4: of a right request nobody is asked who sends it', async () => {
  const { access } = await registered();
  const asking = (): Promise<never> => Promise.reject(new Error('asked'));
  assert.equal((await access.check(makeAuthorizationAsk(), RESOURCE, asking)).redirectUri, CALLBACK);
});

test('Allow keeps a one-time code for five minutes, naming who allowed it, and sends the person back with it and the state', async () => {
  const { access, store } = await registered();
  const dana = makeGrantPerson();
  const back = await access.allow(await access.check(makeAuthorizationAsk(), RESOURCE), [
    makeCodePlace({ rights: 'propose', person: dana }),
  ]);
  assert.deepEqual(
    [back, store.codes.get('sha:secret-1')],
    [
      `${CALLBACK}?code=secret-1&state=state-1`,
      {
        ...makeIssuedCode({ digest: 'sha:secret-1' }),
        places: [{ workspace: 'workspace-1', rights: 'propose', person: makeGrantPerson() }],
        isUsed: false,
      },
    ],
  );
});

test('Cancel sends the person back with access_denied and the state, and keeps no code', async () => {
  const { access, store } = makeAccess();
  const redirectUri = `${CALLBACK}?from=acme`;
  await access.register(makeRegistration({ redirectUris: [redirectUri] }));
  const back = cancelled(await access.check(makeAuthorizationAsk({ redirectUri }), RESOURCE));
  assert.deepEqual(
    [back, store.codes.size],
    [`${CALLBACK}?from=acme&error=access_denied&error_description=The+person+cancelled&state=state-1`, 0],
  );
});

test('a client that gave no state is sent back without one, let in or not', async () => {
  const { access } = await registered();
  const asked = await access.check(makeAuthorizationAsk({ state: undefined }), RESOURCE);
  assert.deepEqual(
    [await access.allow(asked, [makeCodePlace()]), cancelled(asked)],
    [`${CALLBACK}?code=secret-1`, `${CALLBACK}?error=access_denied&error_description=The+person+cancelled`],
  );
});
