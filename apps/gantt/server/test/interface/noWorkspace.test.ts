// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An account in no workspace of the copy, over HTTP (#388): told so by its name and address, let past nothing that
 * belongs to a workspace, and given one it makes on a copy on its own machine, or on an empty server, whose first it is.
 *
 * @remarks
 * Called without a socket, as the router answers, over the copy in memory of `test/waiting.ts`, where Omar is in
 * neither workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { ACME, HOME, openAt, said, type AnswerAt } from '../hostBrowser.ts';
import { demoMadeFor } from '../naming.ts';
import { makeSession, makeSignedIn } from '../signingIn.ts';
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

/**
 * The `/api` routes the app registers that this browser gets past at this address, as `METHOD path`, each one asked for
 * once the browser holds what `hold` gives it, so a route that ends a session leaves the next one asked as itself.
 */
async function pastAt(copy: Copy, origin: string, hold = (): Promise<void> => Promise.resolve()): Promise<string[]> {
  const routes = copy.app.routes.filter(({ method, path }) => method !== 'ALL' && path.startsWith('/api/'));
  const past: string[] = [];
  for (const { method, path } of routes) {
    await hold();
    const { status } = await copy.browser.ask(`${origin}${path.replaceAll(/:\w+(\{[^/]+\})?/gu, 'x1')}`, { method });
    if (status !== 401) past.push(`${method} ${path}`);
  }
  return past.sort();
}

/**
 * The routes Omar, in no workspace and signed in at the copy's own address, gets past at this one and a browser nobody
 * signed in with does not.
 */
async function openToOmar(on: 'net' | 'machine', origin: string): Promise<string[]> {
  const [nobodys, omars] = [await waitingCopy({ on }), await waitingCopy({ on })];
  const [own, anyones] = [on === 'net' ? NET : HOME, await pastAt(nobodys, origin)];
  const his = await pastAt(omars, origin, async () => {
    omarHeld(omars, own);
    await omars.browser.ask(`${own}/api/workspaces`);
  });
  return his.filter((route) => !anyones.includes(route));
}

/** What an account in no workspace may ask for as itself, wherever the copy is. */
const ACCOUNTS = [
  'GET /api/invitations',
  'GET /api/session',
  'POST /api/invitations/accept-open',
  'POST /api/sign-out',
];

/** Omar's session in the browser at this address, its access token run out and good for one renewal. */
function omarsRunOut(copy: Copy, origin = NET): void {
  omarHeld(copy, origin);
  copy.identities.live.delete('access-person-2');
  copy.identities.renewals.set('refresh-person-2', makeSession({ access: 'access-2', refresh: 'refresh-2' }));
}

/** Acme deleted by Dana, its owner, and with `both` Quillbrook by Nadia, so the copy holds no workspace at all. */
async function deleted({ named }: Copy, which: 'acme' | 'both'): Promise<void> {
  await named.first.copy.remove({ by: { email: makeEmail() }, name: 'Acme' });
  if (which === 'both') {
    const beside = await named.workspaces.of('quill-1');
    await beside?.remove({ by: { email: makeEmail('nadia') }, name: 'Quillbrook' });
  }
}

/** Sign out at the copy's own address: the status. */
async function signedOutAt({ browser }: Copy, origin = NET): Promise<number> {
  return (await browser.ask(`${origin}/api/sign-out`, { method: 'POST' })).status;
}

test('AC4: on the internet an account in no workspace gets past what is its own, and no other route', async () => {
  assert.deepEqual(await openToOmar('net', NET), ACCOUNTS);
});

test('AC4: on its own machine it gets past the two routes that make a workspace as well, and no other', async () => {
  const making = ['GET /api/workspaces/address', 'POST /api/workspaces'];
  assert.deepEqual(await openToOmar('machine', HOME), [...ACCOUNTS, ...making].sort());
});

test('#766 AC3: on its own machine it gets past the same at a workspace’s address, on the internet its invitations', async () => {
  const making = ['GET /api/workspaces/address', 'POST /api/workspaces'];
  assert.deepEqual(await openToOmar('machine', ACME), [...ACCOUNTS, ...making].sort());
  const invitations = ['GET /api/invitations', 'POST /api/invitations/accept-open'];
  assert.deepEqual(await openToOmar('net', 'https://acme.vikha.acme.example'), invitations);
});

test('AC4: on the internet the session names an account in none and the ways in, and offers none to make', async () => {
  const copy = await waitingCopy();
  omarHeld(copy);
  const { status, body } = await sessionAt(copy);
  const told = { error: 'This account is in no workspace', reason: 'no-workspace' };
  const account = { name: 'Omar', email: makeEmail('omar') };
  assert.deepEqual([status, body], [403, { ...told, account, ways: ['google'], add: false, copyOwner: false }]);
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

test('AC4: the browser is answered for its sign-in that is in a workspace while that one is in use', async () => {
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

test('AC3: an account in none ends its sign-in on the start of the copy’s own address, wherever it began', async () => {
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
  await demoMadeFor(copy.named, makeOmar());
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

test('AC4: signing out ends the session of an account in none at the server and takes its cookies', async () => {
  const copy = await waitingCopy();
  omarHeld(copy);
  const before = [copy.identities.live.has('access-person-2'), copy.browser.names('vikha.acme.example').length];
  const status = await signedOutAt(copy);
  const after = [copy.identities.live.has('access-person-2'), copy.browser.names('vikha.acme.example').length];
  assert.deepEqual([before, status, after], [[true, 1], 204, [false, 0]]);
  assert.deepEqual(copy.identities.ended, ['access-person-2']);
});

test('AC4: signing out ends the session of an account in no workspace as it was renewed on the way', async () => {
  const copy = await waitingCopy();
  omarsRunOut(copy);
  assert.deepEqual([await signedOutAt(copy), copy.identities.ended], [204, ['access-2']]);
  assert.deepEqual([copy.identities.live.size, copy.browser.names('vikha.acme.example')], [0, []]);
});

test('AC4: at a workspace’s own address an account in none is nobody to sign out, and stays signed in', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  await signInAt(copy.browser, NET);
  const status = await signedOutAt(copy, 'https://acme.vikha.acme.example');
  assert.deepEqual([status, copy.identities.ended, said(await sessionAt(copy)).reason], [401, [], 'no-workspace']);
});

test('on the internet a copy whose every workspace was deleted lets an account make the first, its own', async () => {
  const copy = await waitingCopy();
  await deleted(copy, 'both');
  omarHeld(copy);
  const { status, body } = await sessionAt(copy);
  assert.equal(status, 403);
  assert.partialDeepStrictEqual(body, { reason: 'no-workspace', add: true });
  await copy.browser.ask(`${NET}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  const owner = { person: { email: makeEmail('omar'), rights: { role: 'owner' } }, empty: false };
  assert.partialDeepStrictEqual((await sessionAt(copy)).body, owner);
});

test('a session renewed on the way is kept where a copy holds no workspace at all', async () => {
  const copy = await waitingCopy();
  await deleted(copy, 'both');
  omarsRunOut(copy);
  assert.equal((await sessionAt(copy)).status, 403);
  assert.deepEqual([await signedOutAt(copy), copy.identities.ended], [204, ['access-2']]);
});

test('on the internet a copy that holds a workspace, its first deleted, tells an account it is in none', async () => {
  const copy = await waitingCopy();
  await deleted(copy, 'acme');
  omarHeld(copy);
  const { status, body } = await sessionAt(copy);
  assert.equal(status, 403);
  assert.partialDeepStrictEqual(body, { reason: 'no-workspace', add: false });
});

/** What a browser nobody signed in with is told of whether the copy is empty: as it is made, Acme deleted, and both. */
async function toldEmpty(on: 'net' | 'machine', origin: string): Promise<unknown[]> {
  const [whole, beside, none] = [await waitingCopy({ on }), await waitingCopy({ on }), await waitingCopy({ on })];
  await deleted(beside, 'acme');
  await deleted(none, 'both');
  const answers = [await sessionAt(whole, origin), await sessionAt(beside, origin), await sessionAt(none, origin)];
  return answers.map(({ status, body }) => [status, body]);
}

/** What browsers nobody signed in with are told: these ways in, and of each whether its copy is empty. */
function makeTold(ways: object, ...empties: readonly boolean[]): unknown[] {
  return empties.map((empty) => [401, { error: 'Sign in first', ...ways, empty }]);
}

test('on the internet a signed-out browser is told the copy is empty only when it holds no workspace', async () => {
  assert.deepEqual(await toldEmpty('net', NET), makeTold({ ways: ['google'] }, false, false, true));
});

test('on its own machine a signed-out browser is told the copy is empty while its first workspace is none', async () => {
  const ways = { ways: ['google', 'name'], names: [] };
  assert.partialDeepStrictEqual(await toldEmpty('machine', HOME), makeTold(ways, false, true, true));
});

test('on its own machine a copy with no workspace at all tells an account it is in none and may make one', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await deleted(copy, 'both');
  omarHeld(copy, HOME);
  const { status, body } = await sessionAt(copy, HOME);
  assert.equal(status, 403);
  assert.partialDeepStrictEqual(body, { reason: 'no-workspace', add: true });
});

test('the session checks a token once: of an account in none, of one in a workspace, and one that ended', async () => {
  const [omars, danas, ended] = [await waitingCopy(), await waitingCopy(), await waitingCopy()];
  omarHeld(omars);
  holding(danas, NET, [heldAs(danas, makeSignedIn())], 'workspace-1');
  omarHeld(ended);
  ended.identities.live.clear();
  const statuses = [await sessionAt(omars), await sessionAt(danas), await sessionAt(ended)].map(({ status }) => status);
  assert.deepEqual(statuses, [403, 200, 401]);
  const checked = [omars, danas, ended].map(({ identities }) => identities.checked);
  assert.deepEqual(checked, [['access-person-2'], ['access-person-1'], ['access-person-2']]);
});
