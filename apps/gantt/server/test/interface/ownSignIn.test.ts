// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A sign-in with the copy's own client over HTTP: Google answers at the one registered address, which sends the answer
 * on to the address the sign-in began at, where the browser's cookie is; an answer of nobody's goes to the page only.
 *
 * @remarks
 * Called without a socket, as the router answers. The copy is local: it registers `http://127.0.0.1:63300/auth/back`
 * and is opened at `https://vikha.local`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { openChangingCopy } from '../changingSignIn.ts';
import { makeCopyClient, makeReturns, stopTheClock } from '../ownSignIn.ts';
import { cookieHeader } from '../signingIn.ts';

stopTheClock();

/** Where the copy is opened by name. */
const HERE = 'https://vikha.local';

/** The address registered at Google. */
const REGISTERED = 'http://127.0.0.1:63300/auth/back';

/** The page, told that the sign-in is nobody's now. */
const EXPIRED = '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again&signInWhy=expired';

/** A sign-in begun in a browser at this address of the copy: its state, and the cookie the browser keeps. */
async function begun(origin = HERE) {
  const { send } = await openChangingCopy(makeCopyClient());
  const started = await send({ url: `${origin}/auth/start/google` });
  const state = new URL(started.headers.get('location') ?? '').searchParams.get('state') ?? '';
  return { send, state, cookie: cookieHeader(started.headers.getSetCookie()) };
}

test('an answer at the registered address goes on, only as Google gave it, to where the sign-in began, and signs in there', async () => {
  const { send, state, cookie } = await begun();
  const query = new URLSearchParams({ code: 'code-1', state, scope: 'openid', next: 'https://evil.example' });
  const sentOn = await send({ url: `${REGISTERED}?${query.toString()}` });
  const to = sentOn.headers.get('location') ?? '';
  const back = await send({ url: to, cookie });
  const plan = await send({ url: `${HERE}/api/plan`, cookie: cookieHeader(back.headers.getSetCookie()) });
  assert.deepEqual(
    [sentOn.status, to, sentOn.headers.getSetCookie(), back.headers.get('location'), plan.status],
    [302, `${HERE}/auth/back?${new URLSearchParams({ code: 'code-1', state }).toString()}`, [], '/', 200],
  );
});

test('a sign-in begun at the registered address ends there', async () => {
  const { send, state, cookie } = await begun('http://127.0.0.1:63300');
  const query = new URLSearchParams({ code: 'code-1', state });
  const back = await send({ url: `${REGISTERED}?${query.toString()}`, cookie });
  assert.equal(back.headers.get('location'), '/');
});

test.each([
  ['with its words', { error_description: 'Cancelled' }, 'Cancelled'],
  ['with none, in ours', {}, 'The%20sign-in%20was%20cancelled'],
])('a sign-in the person cancelled at Google is told where it began, %s', async (_how, words, told) => {
  const { send, state, cookie } = await begun();
  const query = new URLSearchParams({ error: 'access_denied', ...words, state });
  const sentOn = await send({ url: `${REGISTERED}?${query.toString()}` });
  const back = await send({ url: sentOn.headers.get('location') ?? '', cookie });
  assert.equal(back.headers.get('location'), `/?signIn=${told}&signInWhy=cancelled`);
});

test('an answer with no state, a changed one, or one for an address not the copy’s goes to the page’s refusal only', async () => {
  const { send, state } = await begun();
  const foreign = makeReturns().state('secret-2', 'https://evil.example/auth/back');
  const states = ['', state.replace('vikha.local', 'evil.example'), foreign, 'https://evil.example/auth/back'];
  const answers = await Promise.all(
    states.map((one) => send({ url: `${REGISTERED}?${new URLSearchParams({ code: 'c', state: one }).toString()}` })),
  );
  const bare = await send({ url: `${REGISTERED}?code=c` });
  assert.deepEqual(
    [...answers, bare].map((answer) => answer.headers.get('location')),
    [EXPIRED, EXPIRED, EXPIRED, EXPIRED, EXPIRED],
  );
});

test('an answer to a sign-in another browser began signs nobody in: its state is not this browser’s, or it keeps none', async () => {
  const { send, state, cookie } = await begun();
  const another = makeReturns().state('secret-9', `${HERE}/auth/back`);
  const [theirs, none] = await Promise.all([
    send({ url: `${HERE}/auth/back?${new URLSearchParams({ code: 'c', state: another }).toString()}`, cookie }),
    send({ url: `${HERE}/auth/back?${new URLSearchParams({ code: 'c', state }).toString()}` }),
  ]);
  assert.deepEqual([theirs.headers.get('location'), none.headers.get('location')], [EXPIRED, EXPIRED]);
});
