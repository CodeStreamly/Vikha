// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An account in no workspace of the copy, over HTTP (#388): told so by its name and address, let past nothing that
 * belongs to a workspace, and given one it makes on a copy on its own machine alone.
 *
 * @remarks
 * Called without a socket, as the router answers, over the copy in memory of `test/waiting.ts`, where Omar is in
 * neither workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { HOME, openAt, said, type AnswerAt } from '../hostBrowser.ts';
import { makeSignedIn } from '../signingIn.ts';
import { signInAt } from '../visiting.ts';
import { heldAs, holding, invited, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** Omar's live session in the browser at this address, no workspace entered with it. */
function omarHeld(copy: Copy, origin = NET): void {
  holding(copy, origin, [heldAs(copy, makeOmar(), { entered: [] })]);
}

/** Who the browser is told it is at this address. */
function sessionAt({ browser }: Copy, origin = NET): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/session`);
}

/** The `/api` routes the app registers that this browser gets past at this address, as `METHOD path`. */
async function pastAt(copy: Copy, origin: string): Promise<string[]> {
  const routes = copy.app.routes.filter(({ method, path }) => method !== 'ALL' && path.startsWith('/api/'));
  const past: string[] = [];
  for (const { method, path } of routes) {
    const { status } = await copy.browser.ask(`${origin}${path.replaceAll(/:\w+(\{[^/]+\})?/gu, 'x1')}`, { method });
    if (status !== 401) past.push(`${method} ${path}`);
  }
  return past.sort();
}

/** The routes Omar, in no workspace, gets past at this address and a browser nobody signed in with does not. */
async function openToOmar(on: 'net' | 'machine', origin: string): Promise<string[]> {
  const [nobodys, omars] = [await waitingCopy({ on }), await waitingCopy({ on })];
  const anyones = await pastAt(nobodys, origin);
  omarHeld(omars, origin);
  return (await pastAt(omars, origin)).filter((route) => !anyones.includes(route));
}

/** What an account in no workspace may ask for as itself, wherever the copy is. */
const ACCOUNTS = ['GET /api/invitations', 'GET /api/session', 'POST /api/invitations/accept-open'];

test('AC4: on the internet an account in no workspace gets past its session and its invitations, and no other route', async () => {
  assert.deepEqual(await openToOmar('net', NET), ACCOUNTS);
});

test('AC4: on its own machine it gets past the two routes that make a workspace as well, and no other', async () => {
  const making = ['GET /api/workspaces/address', 'POST /api/workspaces'];
  assert.deepEqual(await openToOmar('machine', HOME), [...ACCOUNTS, ...making].sort());
});

test('AC4: the session names an account in no workspace, with the ways in, and offers none to make on the internet', async () => {
  const copy = await waitingCopy();
  omarHeld(copy);
  const { status, body } = await sessionAt(copy);
  const told = { error: 'This account is in no workspace', reason: 'no-workspace' };
  const account = { name: 'Omar', email: makeEmail('omar') };
  assert.deepEqual([status, body], [403, { ...told, account, ways: ['google'], add: false }]);
});

test('AC4: on its own machine the session offers it to make one, and tells the names the copy keeps', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await copy.named.entryIn(copy.named.first.copy).enter('Ola');
  omarHeld(copy, HOME);
  const { status, body } = await sessionAt(copy, HOME);
  assert.equal(status, 403);
  assert.partialDeepStrictEqual(body, { reason: 'no-workspace', ways: ['google', 'name'], add: true, names: ['Ola'] });
});

test('AC4: an account taken out of the workspace it has open is told it is in none', async () => {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeOmar())], 'workspace-1');
  assert.equal(said(await sessionAt(copy)).reason, 'no-workspace');
});

test('AC4: an account in no workspace whose session was renewed on the way is still known the next time', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  await signInAt(copy.browser, NET);
  copy.identities.live.delete('access-1');
  const reasons = [said(await sessionAt(copy)).reason, said(await sessionAt(copy)).reason];
  assert.deepEqual(reasons, ['no-workspace', 'no-workspace']);
});

test('AC4: an account nobody vouches for is nobody, never one in no workspace', async () => {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeOmar({ emailVerified: false }), { entered: [] })]);
  assert.equal((await sessionAt(copy)).status, 401);
});

test('AC4: the browser is answered for its sign-in that is in a workspace while that one is the one in use', async () => {
  const copy = await waitingCopy();
  holding(copy, NET, [heldAs(copy, makeSignedIn()), heldAs(copy, makeOmar(), { entered: [] })], 'workspace-1');
  const session = await sessionAt(copy);
  assert.deepEqual([session.status, said(session).person?.name], [200, 'Dana']);
});

test('AC4: at a workspace’s own address an account in no workspace is nobody, and is told nothing of it', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  await signInAt(copy.browser, NET);
  const { status, body } = await sessionAt(copy, 'https://acme.vikha.acme.example');
  assert.deepEqual([status, body], [401, { error: 'Sign in first', ways: ['google'], empty: false }]);
});

test('AC3: an account in no workspace ends its sign-in on the start of the copy’s own address, wherever it began', async () => {
  const [deleting, atAcme] = [await waitingCopy(), await waitingCopy()];
  await Promise.all([deleting, atAcme].map((copy) => invited(copy)));
  const ends = [
    await signInAt(deleting.browser, NET, '/workspace/delete'),
    await signInAt(atAcme.browser, 'https://acme.vikha.acme.example'),
  ];
  assert.deepEqual(
    [ends.map(({ to }) => to), said(await sessionAt(atAcme)).reason],
    [['/', `${NET}/`], 'no-workspace'],
  );
});

test('AC4: an account in no workspace that nobody invited is refused at sign-in, and its session ended', async () => {
  const copy = await waitingCopy();
  const { to } = await signInAt(copy.browser, NET);
  const reason = `${makeEmail('omar')} may not sign in to this copy; ask its owner to add you`;
  assert.deepEqual([to, copy.identities.ended], [`/?signIn=${encodeURIComponent(reason)}`, ['access-1']]);
});

test('AC4: on its own machine an account whose last workspace was deleted makes one and owns it', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await signInAt(copy.browser, HOME);
  const own = await copy.named.workspaces.forPerson(makeEmail('omar'), null);
  await own.remove({ by: { email: makeEmail('omar') }, name: own.held()?.name ?? '' });
  const before = said(await sessionAt(copy, HOME)).reason;
  const made = await copy.browser.ask(`${HOME}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  const { body } = await sessionAt(copy, HOME);
  assert.deepEqual([before, made.status, await openAt(copy.browser, HOME)], ['no-workspace', 201, 'Studio']);
  assert.partialDeepStrictEqual(body, { person: { email: makeEmail('omar'), rights: { role: 'owner' } } });
});

test('AC4: on the internet an account in no workspace makes none', async () => {
  const copy = await waitingCopy();
  omarHeld(copy);
  const made = await copy.browser.ask(`${NET}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  assert.deepEqual([made.status, copy.named.first.store.beside.map(({ name }) => name)], [401, ['Quillbrook']]);
});
