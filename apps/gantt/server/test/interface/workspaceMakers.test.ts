// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who makes workspaces: on a server the copy's owner alone, the owner of its first workspace; on its own machine
 * whoever is in; and what the session tells everybody else.
 *
 * @remarks
 * The copy is the one of `test/waiting.ts`: Dana owns Acme, its first workspace, where Omar is an administrator (a
 * manager who edits the settings too), and Nadia owns Quillbrook beside it. Each asks from a browser of their own.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { makeEmail } from '../factories.ts';
import { HOME, HostBrowser } from '../hostBrowser.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeEntered } from '../switching.ts';
import { heldAs, holding, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** Quillbrook's own address on the copy on a server. */
const QUILLBROOK = 'https://quillbrook.vikha.acme.example';

/** An answer's fields, whatever they hold. */
const ANSWER = z.record(z.string(), z.unknown());

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** Each person's account, and the workspace open in their browser. */
const PEOPLE = {
  dana: { account: makeSignedIn(), open: 'workspace-1' },
  omar: { account: makeOmar(), open: 'workspace-1' },
  nadia: { account: makeSignedIn({ id: 'person-3', email: makeEmail('nadia'), name: 'Nadia' }), open: 'quill-1' },
} as const;

/** One of them. */
type Who = keyof typeof PEOPLE;

/** The copy with Omar kept as Acme's administrator: on a server unless a test says. */
async function sharedBy(on: 'net' | 'machine' = 'net'): Promise<Copy> {
  const copy = await waitingCopy({ on });
  const access = { areas: { settings: 'edit' } } as const;
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'manager', access });
  await copy.named.first.members.keep('workspace-1', { member, by: makeEmail(), note: '' });
  return copy;
}

/** A browser of this person's, signed in at this address with their workspace open. */
function browserOf(copy: Copy, who: Who, origin: string): HostBrowser {
  const [{ account, open }, browser] = [PEOPLE[who], new HostBrowser(copy.app)];
  holding({ ...copy, browser }, origin, [heldAs(copy, account, { entered: [makeEntered({ id: open })] })], open);
  return browser;
}

/** What this browser is answered when it asks for an address, then for a workspace: each status and its body's word. */
async function making(browser: HostBrowser, origin: string): Promise<[number, unknown][]> {
  const free = await browser.ask(`${origin}/api/workspaces/address?address=studio`);
  const made = await browser.ask(`${origin}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  return [
    [free.status, free.body],
    [made.status, made.status === 201 ? 'made' : made.body],
  ];
}

/** Both at the copy's own address, from a browser of this person's. */
function madeBy(copy: Copy, who: Who, origin = NET): Promise<[number, unknown][]> {
  return making(browserOf(copy, who, origin), origin);
}

/** The same of what the session tells them. */
function ownerToldTo(copy: Copy, who: Who, origin = NET): Promise<unknown> {
  return toldOfOwner(browserOf(copy, who, origin), origin);
}

/** The workspaces beside the copy's first, by their names. */
function beside({ named }: Copy): string[] {
  return named.first.store.beside.map(({ name }) => name);
}

/** The answer's `copyOwner`, or that it has no such field. */
function ownerIn(body: unknown): unknown {
  const fields = ANSWER.parse(body);
  return 'copyOwner' in fields ? fields['copyOwner'] : 'not said';
}

/** What the session tells this browser of the copy's owner, as {@link ownerIn} reads it. */
async function toldOfOwner(browser: HostBrowser, origin: string): Promise<unknown> {
  const { status, body } = await browser.ask(`${origin}/api/session`);
  assert.equal(status, 200);
  return ownerIn(body);
}

/** The answers to one who makes no workspace here. */
const REFUSED = [
  [403, { error: 'Only the owner of this copy makes a workspace' }],
  [403, { error: 'Only the owner of this copy makes a workspace' }],
];

/** The answers to one who does. */
const MADE = [
  [200, { ok: true }],
  [201, 'made'],
];

for (const [who, name] of [
  ['the owner of another workspace', 'nadia'],
  ['an administrator of the first workspace', 'omar'],
] as const) {
  test(`on a server ${who} makes no workspace, and the session says the copy is not theirs`, async () => {
    const copy = await sharedBy();
    assert.deepEqual([await madeBy(copy, name), beside(copy)], [REFUSED, ['Quillbrook']]);
    assert.equal(await ownerToldTo(copy, name), false);
  });
}

test('on a server the first workspace’s owner makes another, and the session says nothing of the copy', async () => {
  const copy = await sharedBy();
  assert.deepEqual([await madeBy(copy, 'dana'), beside(copy)], [MADE, ['Quillbrook', 'Studio']]);
  assert.equal(await ownerToldTo(copy, 'dana'), 'not said');
});

test('on a server whoever may make none is told so before what they ask for is read', async () => {
  const omar = browserOf(await sharedBy(), 'omar', NET);
  assert.equal((await omar.ask(`${NET}/api/workspaces`, { method: 'POST', body: { name: '' } })).status, 403);
});

test('once the first workspace has another owner, they make workspaces and the one before does not', async () => {
  const copy = await sharedBy();
  const { store } = copy.named.first;
  assert.ok(store.kept !== null);
  store.kept = { ...store.kept, settings: { ...store.kept.settings, owner: makeEmail('omar') } };
  assert.deepEqual([await madeBy(copy, 'dana'), beside(copy)], [REFUSED, ['Quillbrook']]);
  assert.deepEqual([await madeBy(copy, 'omar'), beside(copy)], [MADE, ['Quillbrook', 'Studio']]);
  assert.deepEqual([await ownerToldTo(copy, 'dana'), await ownerToldTo(copy, 'omar')], [false, 'not said']);
});

test('on a server the owner of a workspace makes none at its own address either, and is told so there', async () => {
  const copy = await sharedBy();
  const browser = browserOf(copy, 'nadia', NET);
  await browser.ask(`${NET}/api/workspaces`);
  assert.deepEqual([await making(browser, QUILLBROOK), beside(copy)], [REFUSED, ['Quillbrook']]);
  assert.equal(await toldOfOwner(browser, QUILLBROOK), false);
});

test('on a server whose first workspace was deleted nobody owns the copy, so nobody makes a workspace', async () => {
  const copy = await sharedBy();
  await copy.named.first.copy.remove({ by: { email: makeEmail() }, name: 'Acme' });
  assert.deepEqual([await madeBy(copy, 'nadia'), beside(copy)], [REFUSED, ['Quillbrook']]);
});

test('on a server an escaped letter in the address of either route passes nobody by', async () => {
  const copy = await sharedBy();
  const browser = browserOf(copy, 'nadia', NET);
  const free = await browser.ask(`${NET}/api/workspaces/%61ddress?address=studio`);
  const made = await browser.ask(`${NET}/api/%77orkspaces`, { method: 'POST', body: { name: 'Studio' } });
  assert.deepEqual([free.status, made.status, beside(copy)], [403, 403, ['Quillbrook']]);
});

test('on a server the list of a person’s workspaces is read by whoever is in one', async () => {
  const copy = await sharedBy();
  const { status } = await browserOf(copy, 'nadia', NET).ask(`${NET}/api/workspaces`);
  assert.equal(status, 200);
});

test('on its own machine whoever is in makes a workspace, and the session says nothing of the copy', async () => {
  const [nadias, omars] = [await sharedBy('machine'), await sharedBy('machine')];
  assert.deepEqual([await madeBy(nadias, 'nadia', HOME), await madeBy(omars, 'omar', HOME)], [MADE, MADE]);
  assert.deepEqual([beside(nadias), beside(omars)], Array(2).fill(['Quillbrook', 'Studio']));
  const told = [await ownerToldTo(nadias, 'nadia', HOME), await ownerToldTo(omars, 'omar', HOME)];
  assert.deepEqual(told, ['not said', 'not said']);
});

test('on a server an account in none is told the copy is not its own; on its own machine nothing of it', async () => {
  const accounts = makeSignedIn({ id: 'person-4', email: makeEmail('ola'), name: 'Ola' });
  const told = async (on: 'net' | 'machine', origin: string): Promise<unknown> => {
    const copy = await sharedBy(on);
    holding(copy, origin, [heldAs(copy, accounts, { entered: [] })]);
    return (await copy.browser.ask(`${origin}/api/session`)).body;
  };
  const [server, machine] = [await told('net', NET), await told('machine', HOME)];
  assert.partialDeepStrictEqual(server, { reason: 'no-workspace', add: false, copyOwner: false });
  assert.partialDeepStrictEqual(machine, { reason: 'no-workspace', add: true });
  assert.equal(ownerIn(machine), 'not said');
});

test('on a server nobody signed in is asked to sign in before any of it', async () => {
  const { browser } = await sharedBy();
  const { status, body } = await browser.ask(`${NET}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  assert.deepEqual([status, body], [401, { error: 'Sign in first' }]);
});
