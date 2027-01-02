// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a client's wrong request leads the browser it came in: back to the client for the person who let it in, and
 * nowhere for anybody else, who is told why in place; a right one opens the window for them all.
 *
 * @remarks
 * Dana and Omar sign in with their accounts on a copy at `vikha.local`, and the Acme Agent asks for a code with no
 * sound challenge; on a copy without sign-in Ola enters by name (`test/lettingIn.ts`).
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { GrantPerson } from '../../src/domain/access.ts';
import { signInLine } from '../../src/interface/signInCookies.ts';
import { slotFor } from '../../src/interface/signIns.ts';
import { CountingSecrets, makeAccess } from '../access.ts';
import { authorizeQuery, CONSENT_HTML } from '../authorizing.ts';
import { openKeptCopy } from '../copying.ts';
import { CALLBACK, makeEmail, makeGrant, makeGrantPerson, makeRegistration } from '../factories.ts';
import { ACME, HOME, HostBrowser } from '../hostBrowser.ts';
import { givenIn, IN_ACME, lettingIn, makeOmar } from '../lettingIn.ts';
import type { MemoryAccess } from '../memoryAccess.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { switcherApp } from '../switcherApp.ts';
import { makeKeptSignIn, makeMembership } from '../switching.ts';

/** The refusal told in place. */
const TOLD = {
  error: 'invalid_request',
  error_description: 'A PKCE challenge with the method S256 is required',
} as const;

/** What a browser is answered that is told it in place. */
const IN_PLACE = { status: 400, body: TOLD, to: null };

/** The same handed back to the client, with its state. */
const BACK = `${CALLBACK}?error=invalid_request&error_description=A+PKCE+challenge+with+the+method+S256+is+required&state=state-1`;

/** The cookies of a browser signed in as Dana, as Omar, as Dana with an hour-old session, and with one that ended. */
const [DANA, OMAR, RENEWED, ENDED] = [
  ['vikha_access=access-1; Path=/'],
  ['vikha_access=access-3; Path=/'],
  ['vikha_access=access-0; Path=/', 'vikha_refresh=refresh-1; Path=/'],
  ['vikha_access=access-0; Path=/', 'vikha_refresh=refresh-0; Path=/'],
] as const;

/** Dana's hour-old session as the browser keeps a sign-in it has entered a workspace with. */
const KEPT = signInLine(
  makeKeptSignIn({
    slot: slotFor('account', 'person-1'),
    way: { kind: 'account', session: { access: 'access-0', refresh: 'refresh-1' }, email: makeEmail() },
  }),
);

/** The request for a code at this address, wrong unless its challenge is a sound one. */
function requestTo(origin: string, method = 'plain'): string {
  return authorizeQuery({ resource: `${origin}/mcp`, code_challenge_method: method });
}

/** What this browser is answered when it brings a wrong request to this address. */
const wrongAt = (browser: HostBrowser, origin = HOME): ReturnType<HostBrowser['ask']> =>
  browser.ask(`${origin}/mcp/authorize?${requestTo(origin)}`);

/** What it is answered when its person turns a wrong request down. */
const turnedDown = (browser: HostBrowser): ReturnType<HostBrowser['ask']> =>
  browser.ask(`${HOME}/mcp/consent`, { method: 'POST', body: { request: requestTo(HOME), answer: 'cancel' } });

/**
 * A copy people sign in to, its consent page built, and a browser with these cookies; Dana's address as she typed it, and
 * Omar in these workspaces.
 */
async function signedIn(cookies: readonly string[], omars = ['workspace-1']) {
  const { belonging, door } = await openKeptCopy();
  const identities = new MemoryIdentities(makeSignedIn({ email: 'Dana@Acme.example' }));
  identities.live.set('access-1', makeSignedIn({ email: 'Dana@Acme.example' }));
  identities.live.set('access-3', makeSignedIn({ id: 'person-2', name: 'Omar', email: makeEmail('omar') }));
  const emails = [makeEmail(), makeEmail('omar')];
  belonging.theirs.set(makeEmail(), ['workspace-1']).set(makeEmail('omar'), omars);
  const signIn = new SignInService(identities, new CountingSecrets(), door);
  const { access, tokens, connections, store } = makeAccess();
  const others = Object.fromEntries(emails.map((email) => [email, [makeMembership({ id: 'workspace-1' })]]));
  const around = { hosts: ['vikha.local', '*.vikha.local'], others };
  const { app, root } = await switcherApp({ signIn, access, tokens, connections }, around);
  writeFileSync(join(root, 'consent.html'), CONSENT_HTML);
  await access.register(makeRegistration());
  const browser = new HostBrowser(app);
  browser.keep('vikha.local', cookies);
  return { browser, store, identities };
}

/** Keep the client let in by this person; by nobody on a copy without sign-in. */
function letInBy(store: MemoryAccess, person: GrantPerson | null): void {
  store.grants.set('grant-1', { ...makeGrant({ person }), isRevoked: false, lastUsedAt: null });
}

test.each([
  ['nobody signed in', []],
  ['a session that ended', ENDED],
] as const)('AC1: a wrong request in a browser with %s is refused in place', async (_, cookies) => {
  const { browser, store } = await signedIn(cookies);
  letInBy(store, makeGrantPerson());
  assert.deepEqual(await wrongAt(browser), IN_PLACE);
});

test('AC1: at a workspace’s address of a copy without sign-in, a wrong request of nobody entered is refused in place, its client let in by nobody named', async () => {
  const { store, fetch } = await lettingIn();
  letInBy(store, null);
  assert.deepEqual(await wrongAt(new HostBrowser({ fetch }), ACME), IN_PLACE);
});

test.each([
  ['Omar alone', makeOmar()],
  ['nobody named', null],
])('AC2: a wrong request of a client let in by %s is refused in place for Dana', async (_, person) => {
  const { browser, store } = await signedIn(DANA);
  letInBy(store, person);
  assert.deepEqual(
    [await wrongAt(browser), await turnedDown(browser)],
    [IN_PLACE, { status: 400, body: { error: TOLD.error_description, redirect: null }, to: null }],
  );
});

test('AC2: a wrong request is refused in place for one entered by name who did not let the client in', async () => {
  const { allow, exchange, browser, store } = await lettingIn();
  await allow([IN_ACME]);
  await exchange();
  givenIn(store, 'workspace-1', makeOmar());
  assert.deepEqual(await wrongAt(browser), IN_PLACE);
});

test('AC3: a wrong request goes back to the client, with its state, for the person who let it in', async () => {
  const { browser, store } = await signedIn(DANA);
  letInBy(store, makeGrantPerson());
  assert.deepEqual(
    [await wrongAt(browser), await turnedDown(browser)],
    [
      { status: 302, body: '', to: BACK },
      { status: 400, body: { error: TOLD.error_description, redirect: BACK }, to: null },
    ],
  );
});

test('AC3: a wrong request goes back for the person who let the client in, in no workspace by now', async () => {
  const { browser, store } = await signedIn(OMAR, []);
  letInBy(store, makeOmar());
  assert.equal((await wrongAt(browser)).to, BACK);
});

test('AC3: a session renewed to learn who asks is kept with the answer that leads back to the client', async () => {
  const { browser, store } = await signedIn(RENEWED);
  letInBy(store, makeGrantPerson());
  const { to } = await wrongAt(browser);
  assert.deepEqual(
    [to, browser.set.map((line) => line.split(';')[0])],
    [BACK, ['vikha_access=access-2', 'vikha_refresh=refresh-2']],
  );
});

test.each([
  ['the lone cookies of a session', RENEWED],
  ['a sign-in the browser keeps', [KEPT]],
] as const)(
  'AC3: an answer with a wrong request, its session in %s, leads back to the client, the session renewed once',
  async (_, cookies) => {
    const { browser, store, identities } = await signedIn(cookies);
    letInBy(store, makeGrantPerson());
    const renewed: string[] = [];
    const renew = identities.renew.bind(identities);
    identities.renew = (refresh) => renew(refresh).finally(() => renewed.push(refresh));
    const answer = await turnedDown(browser);
    assert.deepEqual(
      [answer, renewed],
      [{ status: 400, body: { error: TOLD.error_description, redirect: BACK }, to: null }, ['refresh-1']],
    );
  },
);

test('AC3: on a copy without sign-in a wrong request goes back for who entered by name and let the client in, and for its owner unnamed', async () => {
  const { allow, exchange, browser, store, fetch } = await lettingIn();
  await allow([IN_ACME]);
  await exchange();
  const named = await wrongAt(browser);
  letInBy(store, null);
  assert.deepEqual([named.to, (await wrongAt(new HostBrowser({ fetch }))).to], [BACK, BACK]);
});

test.each([
  ['nobody', []],
  ['Omar', OMAR],
  ['Dana', DANA],
] as const)('AC4: a right request opens the window for %s, and no account is asked for', async (_, cookies) => {
  const { browser, store, identities } = await signedIn(cookies);
  letInBy(store, makeGrantPerson());
  const answer = await browser.ask(`${HOME}/mcp/authorize?${requestTo(HOME, 'S256')}`);
  assert.deepEqual([answer, identities.checked], [{ status: 200, body: CONSENT_HTML, to: null }, []]);
});
