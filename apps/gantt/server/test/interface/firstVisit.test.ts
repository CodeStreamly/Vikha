// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit over HTTP (#386): whoever is new to the copy is told they are in no workspace and may make one, gets
 * past the two routes of the steps and what is their own, and is in the workspace the last step makes.
 *
 * @remarks
 * Called without a socket, as the router answers, over the copy in memory of `test/waiting.ts`: Acme, Dana's, and
 * Quillbrook, Nadia's, or no workspace at all. Omar's account signs in; Ola is a name typed on the copy's own machine.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { enterAt, HOME, openAt, said, type AnswerAt } from '../hostBrowser.ts';
import { signInAt } from '../visiting.ts';
import { heldAs, holding, makeOmar, NET, waitingCopy } from '../waiting.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** The copy on its own machine, or on a server, that never held a workspace. */
function emptyCopy(on: 'net' | 'machine'): Promise<Copy> {
  return waitingCopy({ on, isEmpty: true });
}

/** The last step of making Lumen Works at `lumen`, empty. */
function finishedAt({ browser }: Copy, origin: string): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/workspaces`, { method: 'POST', body: { name: 'Lumen Works', address: 'lumen' } });
}

/** The name and owner of every workspace the copy holds, its first one first. */
function heldIn({ named }: Copy): unknown[] {
  const { kept, beside } = named.first.store;
  return [kept, ...beside].filter((one) => one !== null).map(({ name, settings }) => [name, settings.owner]);
}

/** What the session answers at this address. */
function sessionAt({ browser }: Copy, origin: string): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/session`);
}

test('AC1: a name new to the copy is told it is in no workspace and may make one, and none was made', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  const entered = await copy.browser.ask(`${HOME}/api/who`, { method: 'POST', body: { name: 'Ola' } });
  const { status, body } = await sessionAt(copy, HOME);
  const told = { error: 'This name is in no workspace', reason: 'no-workspace', account: { name: 'Ola', email: null } };
  assert.deepEqual(
    [entered.status, entered.body, status, body, heldIn(copy).length],
    [
      200,
      { person: { name: 'Ola', email: null } },
      403,
      { ...told, ways: ['google', 'name'], names: ['Ola'], add: true },
      2,
    ],
  );
});

test('AC1: a name new to an empty copy is told no more than in any other: that it is in none and may make one', async () => {
  const copy = await emptyCopy('machine');
  await enterAt(copy.browser, HOME);
  const { status, body } = await sessionAt(copy, HOME);
  const other = await waitingCopy({ on: 'machine' });
  await enterAt(other.browser, HOME);
  assert.deepEqual([status, body], [403, (await sessionAt(other, HOME)).body]);
});

test('AC1: the last step makes the name’s workspace, answers its address and opens it', async () => {
  const copy = await emptyCopy('machine');
  await enterAt(copy.browser, HOME);
  const free = await copy.browser.ask(`${HOME}/api/workspaces/address?address=lumen`);
  const made = await finishedAt(copy, HOME);
  assert.deepEqual(
    [free.body, made.status, said(made).url, heldIn(copy), await openAt(copy.browser, HOME)],
    [{ ok: true }, 201, 'https://lumen.vikha.local', [['Lumen Works', nameEmail('Ola')]], 'Lumen Works'],
  );
  assert.partialDeepStrictEqual((await sessionAt(copy, HOME)).body, { person: { name: 'Ola', role: 'owner' } });
});

test('AC1: a name that left the steps meets them again when it is entered again', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await enterAt(copy.browser, HOME);
  await copy.browser.ask(`${HOME}/api/sign-out`, { method: 'POST' });
  const out = await sessionAt(copy, HOME);
  await enterAt(copy.browser, HOME);
  assert.deepEqual(
    [out.status, said(out).names, said(await sessionAt(copy, HOME)).reason],
    [401, ['Ola'], 'no-workspace'],
  );
});

test('AC1: a name entered beside a workspace already open is the one told it is in none', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  holding(copy, HOME, [heldAs(copy, makeOmar({ id: 'person-1', email: makeEmail(), name: 'Dana' }))], 'workspace-1');
  await enterAt(copy.browser, HOME);
  assert.partialDeepStrictEqual((await sessionAt(copy, HOME)).body, { account: { name: 'Ola', email: null } });
});

test('AC1: an account new to a copy on its own machine comes in with no workspace, and may make one', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  const { to } = await signInAt(copy.browser, HOME);
  assert.deepEqual([to, heldIn(copy).length], ['/', 2]);
  const account = { name: 'Omar', email: makeEmail('omar') };
  assert.partialDeepStrictEqual((await sessionAt(copy, HOME)).body, { reason: 'no-workspace', account, add: true });
});

test('AC1: an account new to its own machine is told so on the start, wherever its sign-in began', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  holding(copy, HOME, [], 'gone-1');
  const { to } = await signInAt(copy.browser, HOME, '/workspace/delete');
  assert.deepEqual([to, copy.browser.names('vikha.local').includes('vikha_workspace')], ['/', false]);
});

test('AC1: the first person into an empty copy on a server makes its first workspace and owns it', async () => {
  const copy = await emptyCopy('net');
  const { to } = await signInAt(copy.browser, NET);
  const before = await sessionAt(copy, NET);
  const made = await finishedAt(copy, NET);
  assert.deepEqual(
    [to, before.status, made.status, said(made).url, heldIn(copy)],
    ['/', 403, 201, 'https://lumen.vikha.acme.example', [['Lumen Works', makeEmail('omar')]]],
  );
  const account = { name: 'Omar', email: makeEmail('omar') };
  const told = { error: 'This account is in no workspace', reason: 'no-workspace', account };
  assert.deepEqual(before.body, { ...told, ways: ['google'], add: true });
});

test('AC1: on a server a second newcomer makes nothing once the copy holds a workspace', async () => {
  const copy = await emptyCopy('net');
  await signInAt(copy.browser, NET);
  await copy.named.workspaces.make({ id: 'person-1', email: makeEmail(), name: 'Dana' }, makeAcme());
  const [free, made] = [
    await copy.browser.ask(`${NET}/api/workspaces/address?address=lumen`),
    await finishedAt(copy, NET),
  ];
  assert.deepEqual([free.status, made.status, heldIn(copy)], [401, 401, [['Acme', makeEmail()]]]);
  assert.partialDeepStrictEqual((await sessionAt(copy, NET)).body, { reason: 'no-workspace', add: false });
});

/** Acme, as Dana asks for it. */
function makeAcme(): Parameters<Copy['named']['workspaces']['make']>[1] {
  return { name: 'Acme', address: null, start: 'empty' };
}

test('AC1: on a server of two newcomers who finish the steps at once one makes the first, the other nothing', async () => {
  const copy = await emptyCopy('net');
  await signInAt(copy.browser, NET);
  const { store } = copy.named.first;
  store.keepFirst = () => {
    store.kept = makeKeptWorkspace({ settings: makeWorkspaceSettings({ owner: makeEmail() }) });
    return Promise.resolve(null);
  };
  const made = await finishedAt(copy, NET);
  assert.deepEqual(
    [made.status, made.body, heldIn(copy)],
    [403, { error: 'Only the owner of this copy makes a workspace' }, [['Acme', makeEmail()]]],
  );
});
