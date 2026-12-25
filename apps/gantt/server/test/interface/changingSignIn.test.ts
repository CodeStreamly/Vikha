// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy whose own sign-in client changes while it runs: each request by what is kept when it comes, a request in
 * flight never let through as nobody, and a client whose secret cannot be opened never taken for none.
 *
 * @remarks
 * Called without a socket, as the router answers. `plan.acme.example` is a public name the copy answers.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { EventReader } from '../changing.ts';
import { openChangingCopy } from '../changingSignIn.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { takeIntoUse } from '../signInClients.ts';
import { cookieHeader } from '../signingIn.ts';

stopTheClock();

/** The local copy's address by name. */
const HERE = 'https://vikha.local';

/** The address of a copy on the internet. */
const PUBLIC = 'https://plan.acme.example';

/** What a copy answers nobody: its status for the plan, its people, the start of a sign-in and a sign-out, and the ways its session names. */
async function answersNobody(send: Awaited<ReturnType<typeof openChangingCopy>>['send']): Promise<unknown[]> {
  const paths = ['/api/plan', '/api/members', '/auth/start/google', '/auth/back'];
  const answers = await Promise.all(paths.map((path) => send({ url: `${HERE}${path}` })));
  const session: unknown = await (await send({ url: `${HERE}/api/session` })).json();
  return [...answers.map((answer) => answer.status), session];
}

test('a client kept closes the running copy at once and starts sign-ins with it; removed, the copy is as it was', async () => {
  const { send, own, trials } = await openChangingCopy();
  const before = await answersNobody(send);
  await takeIntoUse(own, trials);
  const during = await answersNobody(send);
  await own.remove();
  const open = [200, 404, 404, 302, { error: 'Enter first', ways: ['name'], empty: false, names: [] }];
  const closed = [401, 401, 302, 302, { error: 'Sign in first', ways: ['google', 'name'], empty: false, names: [] }];
  assert.deepEqual([before, during, await answersNobody(send)], [open, closed, open]);
});

test('a client replaced by another is the one the next sign-in goes to Google with', async () => {
  const { send, own, trials } = await openChangingCopy(makeCopyClient());
  await takeIntoUse(own, trials, makeCopyClient({ id: 'client-2' }));
  const started = await send({ url: `${HERE}/auth/start/google` });
  assert.equal(new URL(started.headers.get('location') ?? '').searchParams.get('client_id'), 'client-2');
});

test('a copy on the internet whose client is removed while a request is checked lets nobody through', async () => {
  const { send, own, sessions } = await openChangingCopy(makeCopyClient(), 'plan.acme.example');
  const asked: string[] = [];
  sessions.live = async (digest) => {
    asked.push(digest);
    await own.remove();
    return null;
  };
  const during = await send({ url: `${PUBLIC}/api/plan`, cookie: 'vikha_access=secret-1' });
  const after = await send({ url: `${PUBLIC}/api/plan` });
  assert.deepEqual([asked, during.status, after.status], [['sha:secret-1'], 401, 403]);
});

test('a client whose secret cannot be opened leaves a copy on the internet closed, never open to nobody', async () => {
  const { send } = await openChangingCopy({ ...makeCopyClient(), secret: () => null }, 'plan.acme.example');
  const answers = await Promise.all(['/api/plan', '/api/session'].map((path) => send({ url: `${PUBLIC}${path}` })));
  assert.deepEqual(
    answers.map((answer) => answer.status),
    [401, 401],
  );
});

test('a client whose secret cannot be opened leaves a local copy closed to nobody and open to who enters by name', async () => {
  const { send } = await openChangingCopy({ ...makeCopyClient(), secret: () => null });
  const entered = await send({ url: `${HERE}/api/who`, body: { name: 'Ola' } });
  const cookie = cookieHeader(entered.headers.getSetCookie());
  const plans = [await send({ url: `${HERE}/api/plan` }), await send({ url: `${HERE}/api/plan`, cookie })];
  assert.deepEqual([entered.status, plans.map((plan) => plan.status)], [200, [401, 200]]);
});

test('a stream nobody signed in for ends once the copy has sign-in', async () => {
  const { send, own, trials, feed } = await openChangingCopy();
  const events = new EventReader(await send({ url: `${HERE}/api/changes` }));
  const first = await events.next();
  await takeIntoUse(own, trials);
  feed.tell('workspace-1');
  assert.deepEqual([first?.['event'], (await events.next())?.['event']], ['now', 'gone']);
});
