// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace that has its owner's account is entered with it alone, over HTTP (#768): what its address offers, what a
 * name is answered there and at the copy's own address, and when the names are a way in again.
 *
 * @remarks
 * The copy is `test/entering.ts`'s: Acme has Ola's account, Quillbrook is Dana's by her name alone.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { cameByName, giveBackInStore, openEntered, signedInAt, type EnteredCopy } from '../entering.ts';
import { makeEmail } from '../factories.ts';
import { ACME, enterAt, HOME, QUILLBROOK, said, type AnswerAt, type HostBrowser } from '../hostBrowser.ts';

/** The session as this browser reads it at the address. */
function sessionAt(browser: HostBrowser, origin: string): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/session`);
}

/** What a browser nobody signed in on is offered at the address: the ways, and the names. */
async function offeredAt({ browser }: EnteredCopy, origin: string): Promise<unknown[]> {
  const { ways, names } = said(await sessionAt(browser(), origin));
  return [ways, names];
}

/** This name typed at the address in a new browser. */
function typedAt(browser: HostBrowser, origin: string, name: string): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/who`, { method: 'POST', body: { name } });
}

test('AC1: a workspace with its owner’s account offers the account alone at its address, and no names', async () => {
  assert.deepEqual(await offeredAt(await openEntered(), ACME), [['google'], undefined]);
});

test('AC1: the owner’s account comes into the workspace no name opens', async () => {
  const browser = (await openEntered()).browser();
  await signedInAt(browser, ACME);
  const session = await sessionAt(browser, ACME);
  assert.deepEqual([session.status, said(session).person?.name], [200, 'Ola Berg']);
});

test.for(['Ola', 'Omar', 'Quill'])('AC2: %s typed at that workspace is refused, and nothing is kept', async (name) => {
  const copy = await openEntered();
  const browser = copy.browser();
  const { status, body } = await typedAt(browser, ACME, name);
  const kept = (await copy.named.names.all()).map((one) => one.name);
  assert.deepEqual(
    [status, body, browser.set, kept],
    [403, { error: 'This workspace is entered with Google', reason: 'account-only' }, [], ['Ola', 'Dana', 'Omar']],
  );
});

test.for(['Ola', 'Omar'])('AC2: a browser that was in by the name %s is asked to sign in there', async (name) => {
  const browser = await cameByName(await openEntered(), ACME, name);
  const { status, body } = await sessionAt(browser, ACME);
  const plan = await browser.ask(`${ACME}/api/plan`);
  assert.deepEqual([status, body, plan.status], [401, { error: 'Sign in first', ways: ['google'], empty: false }, 401]);
});

test('AC2: at the copy’s own address too a name of that workspace alone is refused, and is nobody', async () => {
  const copy = await openEntered();
  const [came, fresh] = [await cameByName(copy, HOME), copy.browser()];
  const refused = await typedAt(fresh, HOME, 'Ola');
  const statuses = [(await sessionAt(came, HOME)).status, (await came.ask(`${HOME}/api/plan`)).status];
  assert.deepEqual(
    [refused.status, refused.body, statuses],
    [403, { error: 'What this name was in is entered with Google', reason: 'account-only' }, [401, 401]],
  );
});

test('AC2: a name shut out is told only that it is not in a workspace the names open', async () => {
  const { status, body } = await typedAt((await openEntered()).browser(), QUILLBROOK, 'Ola');
  assert.deepEqual([status, body], [403, { error: 'This name is not in the workspace at this address' }]);
});

test('AC2: a name in another workspace too goes on there, and is not led to the one no name opens', async () => {
  const copy = await openEntered();
  const member = workspaceMember({ email: nameEmail('Omar'), person: null, role: 'member' });
  await copy.named.first.members.keep('quill-1', { member, by: makeEmail('dana'), note: '' });
  const browser = await cameByName(copy, ACME, 'Omar');
  const rows = said(await browser.ask(`${HOME}/api/workspaces`)).workspaces.map(({ name }) => name);
  const { lead } = said(await sessionAt(browser, HOME));
  const { status } = await sessionAt(browser, ACME);
  assert.deepEqual([rows, lead, status], [['Quillbrook'], QUILLBROOK, 401]);
});

test('AC3: no sign-in of the copy lists a name that is in such workspaces alone', async () => {
  const copy = await openEntered();
  const ways = ['google', 'name'];
  assert.deepEqual(
    [await offeredAt(copy, HOME), await offeredAt(copy, QUILLBROOK)],
    [
      [ways, ['Dana']],
      [ways, ['Dana']],
    ],
  );
});

test('AC4: a workspace with no account of its owner is entered by the name, the account beside it', async () => {
  const copy = await openEntered();
  const browser = copy.browser();
  const status = await enterAt(browser, QUILLBROOK, 'Dana');
  assert.deepEqual([status, said(await sessionAt(browser, QUILLBROOK)).person?.name], [200, 'Dana']);
});

test.for([
  ['the client is removed', null],
  ['another company’s client takes its place', { kind: 'company', domain: 'lumen.example' }],
] as const)('AC5: once %s, the names open the workspace again', async ([, audience]) => {
  const copy = await openEntered();
  const browser = await cameByName(copy, ACME);
  const shut = (await sessionAt(browser, ACME)).status;
  copy.now.audience = audience;
  const offered = await offeredAt(copy, ACME);
  assert.deepEqual(
    [shut, (await sessionAt(browser, ACME)).status, await enterAt(copy.browser(), ACME, 'Omar'), offered],
    [
      401,
      200,
      200,
      [
        ['google', 'name'],
        ['Ola', 'Dana', 'Omar'],
      ],
    ],
  );
});

test('AC6: a name given back by another process opens the workspace from the next request, as its owner', async () => {
  const copy = await openEntered();
  const shut = await enterAt(copy.browser(), ACME, 'Priya');
  await copy.named.entryIn(copy.named.first.copy).kept('Priya');
  giveBackInStore(copy, 'Priya');
  const browser = copy.browser();
  const entered = await enterAt(browser, ACME, 'Priya');
  const session = await sessionAt(browser, ACME);
  const place = await copy.named.workspaces.memberIn('workspace-1', nameEmail('Priya'));
  assert.deepEqual([shut, entered, session.status, place?.role], [403, 200, 200, 'owner']);
});

test('a copy on a server has no names, whatever its workspaces’ owners sign in with', async () => {
  const now = { isOnOwnMachine: false, audience: { kind: 'anyone' } } as const;
  const copy = await openEntered({ hosts: ['vikha.acme.example', '*.vikha.acme.example'], now });
  const [home, acme] = ['https://vikha.acme.example', 'https://acme.vikha.acme.example'];
  const typed = await typedAt(copy.browser(), acme, 'Ola');
  assert.deepEqual(
    [await offeredAt(copy, home), await offeredAt(copy, acme), typed.status, typed.body],
    [[['google'], undefined], [['google'], undefined], 404, { error: 'Not Found' }],
  );
});
