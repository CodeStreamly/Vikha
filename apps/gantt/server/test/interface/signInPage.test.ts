// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page a sign-in started from: the answer ends there, signed in or refused, whichever server signs the copy's
 * people in, and an address that is not one of the copy's pages ends on its start.
 *
 * @remarks
 * Called without a socket, as the router answers. With the copy's own client the provider answers at
 * `http://127.0.0.1:63300/auth/back`; with a sign-in server the answer comes to where the sign-in began.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { doorOf } from '../../src/application/signInDoor.ts';
import { makeApp } from '../../src/interface/http.ts';
import { CountingSecrets } from '../access.ts';
import { authorizeQuery } from '../authorizing.ts';
import { openChangingCopy } from '../changingSignIn.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { cookieHeader, makeProof, MemoryIdentities, NOBODY } from '../signingIn.ts';

stopTheClock();

/** Where the copy is opened. */
const HERE = 'https://vikha.local';

/** The delete page as an agent's link opens it. */
const PAGE = '/workspace/delete?workspace=lumen-1';

/** How a copy answers a request at this address with this Cookie header. */
type Send = (sent: { readonly url: string; readonly cookie?: string }) => Promise<Response>;

/** A copy whose people a sign-in server signs in: Dana, with the code `code-1`. */
async function serverCopy(): Promise<Send> {
  const root = folder();
  const over = await services(root, new KeptReports());
  const door = doorOf(over.workspace, NOBODY);
  const signIn = new SignInService(new MemoryIdentities(), new CountingSecrets(), door);
  const app = makeApp({ ...over, signIn }, { static: root, hosts: new Set(['vikha.local']) });
  return async ({ url, cookie = '' }) =>
    app.fetch(new Request(url, { headers: { Host: 'vikha.local', Cookie: cookie } }));
}

/** The start of a sign-in from this page (none: it says none). */
function startFrom(page?: string): string {
  return `${HERE}/auth/start/google${page === undefined ? '' : `?page=${encodeURIComponent(page)}`}`;
}

/** Where the browser is sent once this answer comes back to a sign-in started from this page. */
async function endedOn(send: Send, page: string | undefined, answer: string): Promise<string | null> {
  const cookie = cookieHeader((await send({ url: startFrom(page) })).headers.getSetCookie());
  return (await send({ url: `${HERE}/auth/back?${answer}`, cookie })).headers.get('location');
}

/** The cookie of a begun sign-in that names this page. */
function begunOn(page: string): string {
  return `vikha_verifier=${Buffer.from(JSON.stringify({ ...makeProof(), page })).toString('base64url')}`;
}

test('with a sign-in server, a sign-in from the delete page is back on it, its workspace still named', async () => {
  const send = await serverCopy();
  assert.equal(await endedOn(send, PAGE, 'code=code-1'), PAGE);
});

test("with the copy's own client, a sign-in from the delete page is back on it by the registered address", async () => {
  const { send } = await openChangingCopy(makeCopyClient());
  const started = await send({ url: startFrom(PAGE) });
  const to = new URL(started.headers.get('location') ?? '');
  const query = new URLSearchParams({ code: 'code-1', state: to.searchParams.get('state') ?? '' });
  const sentOn = await send({ url: `http://127.0.0.1:63300/auth/back?${query.toString()}` });
  const back = await send({
    url: sentOn.headers.get('location') ?? '',
    cookie: cookieHeader(started.headers.getSetCookie()),
  });
  assert.deepEqual(
    [
      back.headers.get('location'),
      to.href.includes('delete'),
      (sentOn.headers.get('location') ?? '').includes('delete'),
    ],
    [PAGE, false, false],
  );
});

test('a sign-in started from the start, or from no page of the copy, ends on the start and keeps no page', async () => {
  const pages = [undefined, '/', 'https://evil.example/workspace/delete', '//evil.example', '/auth/start/google'];
  const ended = await Promise.all(
    pages.map(async (page) => {
      const started = await (await serverCopy())({ url: startFrom(page) });
      return [await endedOn(await serverCopy(), page, 'code=code-1'), cookieHeader(started.headers.getSetCookie())];
    }),
  );
  const plain = ['/', `vikha_verifier=${Buffer.from(JSON.stringify(makeProof())).toString('base64url')}`];
  assert.deepEqual(ended, [plain, plain, plain, plain, plain]);
});

test('a page changed in the cookie to one of another site is refused where it is used', async () => {
  const pages = ['https://evil.example/', '//evil.example', String.raw`/\evil.example`, '/auth/start/google', ''];
  const answers = await Promise.all(
    pages.map(async (page) => (await serverCopy())({ url: `${HERE}/auth/back?code=code-1`, cookie: begunOn(page) })),
  );
  assert.deepEqual(
    answers.map((answer) => answer.headers.get('location')),
    ['/', '/', '/', '/', '/'],
  );
});

test('a sign-in the person cancelled goes back with its reason to the page it started from', async () => {
  const cancelled = 'error=access_denied&error_description=The+person+cancelled';
  const send = await serverCopy();
  assert.deepEqual(
    [
      await endedOn(send, PAGE, cancelled),
      await endedOn(send, '/workspace/delete', cancelled),
      await endedOn(send, undefined, cancelled),
    ],
    [
      `${PAGE}&signIn=The%20person%20cancelled&signInWhy=cancelled`,
      '/workspace/delete?signIn=The%20person%20cancelled&signInWhy=cancelled',
      '/?signIn=The%20person%20cancelled&signInWhy=cancelled',
    ],
  );
});

test('a sign-in the provider gives no words for says that it was cancelled, or the provider’s own code', async () => {
  const send = await serverCopy();
  const cancelled = '/?signIn=The%20sign-in%20was%20cancelled&signInWhy=cancelled';
  assert.deepEqual(
    [
      await endedOn(send, undefined, 'error=access_denied'),
      await endedOn(send, undefined, 'error=access_denied&error_description='),
      await endedOn(send, undefined, 'error=server_error&error_description='),
    ],
    [cancelled, cancelled, '/?signIn=server_error'],
  );
});

test('#689: a refusal the sign-in server names by a code of its own is no person who cancelled', async () => {
  const send = await serverCopy();
  const refusals = ['&error_description=Signups+not+allowed', ''].map(
    (words) => `error=access_denied&error_code=signup_disabled${words}`,
  );
  assert.deepEqual(await Promise.all(refusals.map((refusal) => endedOn(send, undefined, refusal))), [
    '/?signIn=Signups%20not%20allowed',
    '/?signIn=access_denied',
  ]);
});

test('a code the server refuses goes back with its reason to the page the sign-in started from', async () => {
  assert.equal(await endedOn(await serverCopy(), PAGE, 'code=code-9'), `${PAGE}&signIn=The%20code%20is%20not%20valid`);
});

test('#433 AC5: a sign-in from a link to a page of the plan ends on it, a refusal with its reason first', async () => {
  const send = await serverCopy();
  const link = '/#/project?item=prj:p1';
  const cancelled = 'error=access_denied&error_description=Cancelled';
  assert.deepEqual(
    [await endedOn(send, link, 'code=code-1'), await endedOn(send, link, cancelled)],
    [link, '/?signIn=Cancelled&signInWhy=cancelled#/project?item=prj:p1'],
  );
});

/** An AI client's request in the consent window, as the window starts a sign-in from it. */
const REQUEST = `/connect?${authorizeQuery()}`;

test("a sign-in from the consent window, cancelled too, is back on the client's request, whole", async () => {
  const send = await serverCopy();
  const cancelled = 'error=access_denied&error_description=The+person+cancelled';
  assert.deepEqual(
    [await endedOn(send, REQUEST, 'code=code-1'), await endedOn(send, REQUEST, cancelled)],
    [REQUEST, `${REQUEST}&signIn=The%20person%20cancelled&signInWhy=cancelled`],
  );
});

test('the authorization endpoint is no page a sign-in ends on: it may send the browser on to a client', async () => {
  assert.equal(await endedOn(await serverCopy(), `/mcp/authorize?${authorizeQuery()}`, 'code=code-1'), '/');
});
