// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy on a server whose sign-up is open (#394): any account a way vouches for comes in and makes a workspace of its
 * own, sees that one alone, and what the whole copy shares stays its owner's, whom its environment names.
 *
 * @remarks
 * The copy is the one of `test/waiting.ts`: Dana owns Acme, its first workspace, and is the copy's owner; Nadia owns
 * Quillbrook beside it. Omar's account signs in with `code-1` and is in neither.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import { makeEmail } from '../factories.ts';
import { HOME, HostBrowser, said } from '../hostBrowser.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeEntered } from '../switching.ts';
import { signInAt } from '../visiting.ts';
import { heldAs, holding, invited, lumenFrom, makeOmar, NET, ownersIn, waitingCopy } from '../waiting.ts';

/** Acme's own address, and that of the workspace Omar makes. */
const [ACME, LUMEN] = ['https://acme.vikha.acme.example', 'https://lumen.vikha.acme.example'];

/** What a session says of whose the copy is, and whether the person makes workspaces. */
const TOLD = z.object({ copyOwner: z.literal(false).optional(), add: z.boolean().optional() });

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** Dana's copy on a server, its sign-up open, where this account signs in. */
function openTo(account: SignedIn = makeOmar(), isEmpty = false): Promise<Copy> {
  return waitingCopy({ account, isEmpty, isSignUpOpen: true, namedOwner: makeEmail() });
}

/** What the session in this browser says of the copy's owner and of making one: undefined where it says nothing. */
async function toldAt(browser: HostBrowser, origin = NET): Promise<unknown[]> {
  const told = TOLD.parse((await browser.ask(`${origin}/api/session`)).body);
  return [told.copyOwner, told.add];
}

/** A browser of Nadia's, her Quillbrook open. */
function nadiasIn(copy: Copy): HostBrowser {
  const [account, browser] = [
    makeSignedIn({ id: 'person-3', email: makeEmail('nadia'), name: 'Nadia' }),
    new HostBrowser(copy.app),
  ];
  const held = heldAs(copy, account, { entered: [makeEntered({ id: 'quill-1' })] });
  holding({ ...copy, browser }, NET, [held], 'quill-1');
  return browser;
}

test('AC7: an account in no workspace comes in, is told it may make one, and that the copy is not its own', async () => {
  const copy = await openTo();
  const { to } = await signInAt(copy.browser, NET);
  const { status, body } = await copy.browser.ask(`${NET}/api/session`);
  const account = { name: 'Omar', email: makeEmail('omar') };
  const told = { error: 'This account is in no workspace', reason: 'no-workspace', account, ways: ['google'] };
  assert.deepEqual([to, status, body], ['/', 403, { ...told, add: true, copyOwner: false }]);
});

test('AC7: it makes a workspace of its own and owns it, beside those there are', async () => {
  const copy = await openTo();
  await signInAt(copy.browser, NET);
  const free = await copy.browser.ask(`${NET}/api/workspaces/address?address=lumen`);
  const made = await lumenFrom(copy.browser);
  assert.deepEqual([free.status, free.body, made.status, said(made).url], [200, { ok: true }, 201, LUMEN]);
  const owners = [
    ['Acme', makeEmail()],
    ['Quillbrook', makeEmail('nadia')],
    ['Lumen Works', makeEmail('omar')],
  ];
  assert.deepEqual(ownersIn(copy), owners);
});

test('AC7: whoever made one lists that one alone, and another workspace’s address answers them nothing of it', async () => {
  const copy = await openTo();
  await signInAt(copy.browser, NET);
  await lumenFrom(copy.browser);
  const list = await copy.browser.ask(`${NET}/api/workspaces`);
  assert.partialDeepStrictEqual(list.body, { workspaces: [{ name: 'Lumen Works' }] });
  const [session, plan] = [await copy.browser.ask(`${ACME}/api/session`), await copy.browser.ask(`${ACME}/api/plan`)];
  const error = 'You are not in the workspace at this address';
  assert.deepEqual([session.status, plan.status, plan.body], [403, 403, { error, reason: 'not-a-member' }]);
  assert.deepEqual(session.body, { error, reason: 'not-a-member', ways: ['google'], email: makeEmail('omar') });
});

test('AC7: before it makes one, nothing of the copy’s workspaces is answered to it', async () => {
  const { browser } = await openTo();
  await signInAt(browser, NET);
  const paths = ['/api/plan', '/api/members', '/api/settings', '/api/workspaces', '/api/export'];
  const answers = await Promise.all(paths.map((path) => browser.ask(`${NET}${path}`)));
  assert.deepEqual(
    answers.map(({ status }) => status),
    [401, 401, 401, 200, 401],
  );
});

test('AC7: whoever is in a workspace already makes another, and the session says so beside whose the copy is', async () => {
  const copy = await openTo();
  const nadias = nadiasIn(copy);
  assert.deepEqual(await toldAt(nadias), [false, true]);
  assert.deepEqual([(await lumenFrom(nadias)).status, ownersIn(copy).length], [201, 3]);
});

test('AC7: the copy’s owner is told nothing of either', async () => {
  const copy = await openTo();
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'workspace-1');
  assert.deepEqual(await toldAt(copy.browser), [undefined, undefined]);
});

test('AC7: what the whole copy shares stays its owner’s, whoever has a workspace there', async () => {
  const nadias = nadiasIn(await openTo());
  const { status, body } = await nadias.ask(`${NET}/api/updates/channel`, { method: 'PUT', body: { channel: 'edge' } });
  assert.deepEqual([status, body], [403, { error: 'Only the owner of this copy changes the update channel' }]);
});

/** A browser of Dana's, whose copy it is, in no workspace of it. */
function danasIn(copy: Copy): HostBrowser {
  const browser = new HostBrowser(copy.app);
  holding({ ...copy, browser }, NET, [heldAs(copy, makeSignedIn(), { entered: [] })]);
  return browser;
}

test('AC7: whoever comes first into an empty copy owns the workspace they make, and never the copy', async () => {
  const copy = await openTo(makeOmar(), true);
  await signInAt(copy.browser, NET);
  const [before, danas] = [await toldAt(copy.browser), danasIn(copy)];
  const [first, once] = [await lumenFrom(copy.browser), await toldAt(copy.browser)];
  assert.deepEqual([first.status, ownersIn(copy)], [201, [['Lumen Works', makeEmail('omar')]]]);
  assert.deepEqual(
    [before, once, await toldAt(danas)],
    [
      [false, true],
      [false, true],
      [undefined, true],
    ],
  );
});

test('AC7: once its only workspace is deleted, the next to make one does not get the copy with it', async () => {
  const copy = await openTo(makeOmar(), true);
  const danas = danasIn(copy);
  await lumenFrom(danas);
  await copy.named.first.copy.remove({ by: { email: makeEmail() }, name: 'Lumen Works' });
  await signInAt(copy.browser, NET);
  await lumenFrom(copy.browser);
  const asked = { method: 'PUT', body: { channel: 'edge' } };
  const { status, body } = await copy.browser.ask(`${NET}/api/updates/channel`, asked);
  assert.deepEqual([status, body], [403, { error: 'Only the owner of this copy changes the update channel' }]);
  assert.deepEqual(
    [await toldAt(copy.browser), await toldAt(danas)],
    [
      [false, true],
      [undefined, true],
    ],
  );
});

test('AC7: the page is not told the copy is empty, where whoever makes its first workspace would not own it', async () => {
  const { browser } = await openTo(makeOmar(), true);
  assert.partialDeepStrictEqual((await browser.ask(`${NET}/api/session`)).body, { empty: false });
});

test('a copy its environment names the owner of lets them in while its sign-up is not open, and nobody else', async () => {
  const [danas, omars] = await Promise.all(
    [makeSignedIn(), makeOmar()].map((account) => waitingCopy({ account, isEmpty: true, namedOwner: makeEmail() })),
  );
  assert.ok(danas !== undefined && omars !== undefined);
  await Promise.all([signInAt(danas.browser, NET), signInAt(omars.browser, NET)]);
  const told = await toldAt(danas.browser);
  const made = [await lumenFrom(danas.browser), await lumenFrom(omars.browser)];
  assert.deepEqual([told, made.map(({ status }) => status), ownersIn(omars)], [[undefined, true], [201, 401], []]);
});

test('AC7: an address nobody vouches for comes in nowhere, as on any copy', async () => {
  const copy = await openTo(makeOmar({ emailVerified: false }));
  const { to } = await signInAt(copy.browser, NET);
  const { status } = await copy.browser.ask(`${NET}/api/session`);
  assert.deepEqual([to?.startsWith('/?signIn='), status, ownersIn(copy).length], [true, 401, 2]);
});

test('AC7: with its sign-up not open the same account is turned away, and makes nothing', async () => {
  const copy = await waitingCopy();
  const { to } = await signInAt(copy.browser, NET);
  const made = await lumenFrom(copy.browser);
  assert.deepEqual([to?.startsWith('/?signIn='), made.status, ownersIn(copy).length], [true, 401, 2]);
});

test('AC7: an account invited still finds its invitation, and may make a workspace too', async () => {
  const copy = await openTo();
  await invited(copy);
  await signInAt(copy.browser, NET);
  const waiting = await copy.browser.ask(`${NET}/api/invitations`);
  assert.partialDeepStrictEqual(waiting.body, { invitations: [{ workspace: { name: 'Acme' } }] });
  assert.equal((await lumenFrom(copy.browser)).status, 201);
});

test('on the copy’s own machine nothing changes: the session says nothing of whose the copy is', async () => {
  const copy = await waitingCopy({ on: 'machine', isSignUpOpen: true });
  await signInAt(copy.browser, HOME);
  assert.deepEqual(await toldAt(copy.browser, HOME), [undefined, true]);
});
