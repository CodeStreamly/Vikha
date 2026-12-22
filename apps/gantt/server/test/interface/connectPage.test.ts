// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window's own address, `/connect`, which a sign-in may end on: whatever the client's request says, opening
 * it sends the page and nothing else, to a person signed in or not.
 *
 * @remarks
 * The authorization endpoint answers the same requests by sending the browser on to the client (`consent.test.ts`).
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { makeApp } from '../../src/interface/http.ts';
import { CountingSecrets, makeAccess } from '../access.ts';
import { authorizeQuery, CONSENT_HTML, posted, toCopy } from '../authorizing.ts';
import { openKeptCopy } from '../copying.ts';
import { CALLBACK } from '../factories.ts';
import { fromDana } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';

/** A copy with sign-in, Dana signed in to it and the Acme Agent registered, its folder holding the consent page or not. */
async function openedCopy(hasPage = true) {
  const [root, memory, made, identities] = [folder(), await openKeptCopy(), makeAccess(), new MemoryIdentities()];
  if (hasPage) writeFileSync(join(root, 'consent.html'), CONSENT_HTML);
  identities.live.set('access-1', makeSignedIn());
  const over = {
    ...{ access: made.access, tokens: made.tokens, connections: made.connections, workspace: memory.copy },
    signIn: new SignInService(identities, new CountingSecrets(), memory.door),
  };
  const app = makeApp({ ...(await services(root, new KeptReports())), ...over }, { static: root, hosts: new Set() });
  await app.fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  return { store: made.store, fetch: async (request: Request) => app.fetch(request) };
}

/** What an opened page shows a browser: the status, where it is sent on, the cookies set, the text. */
async function seenIn(answer: Response): Promise<unknown[]> {
  return [answer.status, answer.headers.get('Location'), answer.headers.getSetCookie(), await answer.text()];
}

test.each([
  ['a sound request', authorizeQuery()],
  ['a bad PKCE challenge', authorizeQuery({ code_challenge: 'short' })],
  ['a PKCE method that is not S256', authorizeQuery({ code_challenge_method: 'plain' })],
  ['a response type that is not offered', authorizeQuery({ response_type: 'token' })],
  ['a resource of another copy', authorizeQuery({ resource: 'https://other.acme.example/mcp' })],
  ['a client nobody registered', authorizeQuery({ client_id: 'client-9' })],
  ['a redirect URI the client never registered', authorizeQuery({ redirect_uri: 'https://evil.example/cb' })],
  ['no request at all', ''],
])('with %s it is the page alone, signed in or not: sent nowhere, no code issued', async (_which, query) => {
  const { fetch, store } = await openedCopy();
  const opened = [
    await seenIn(await fetch(toCopy(`/connect?${query}`))),
    await seenIn(await fetch(fromDana(toCopy(`/connect?${query}`)))),
  ];
  const page = [200, null, [], CONSENT_HTML];
  assert.deepEqual([opened, store.codes.size], [[page, page], 0]);
});

test('no other site may frame it', async () => {
  const { headers } = await (await openedCopy()).fetch(toCopy('/connect'));
  assert.deepEqual(
    [headers.get('Content-Type'), headers.get('X-Frame-Options'), headers.get('Content-Security-Policy')],
    ['text/html; charset=utf-8', 'DENY', "frame-ancestors 'none'"],
  );
});

test('a build without the consent page says so', async () => {
  const answer = await (await openedCopy(false)).fetch(toCopy('/connect'));
  assert.deepEqual([answer.status, await answer.json()], [404, { error: 'This build holds no consent page' }]);
});
