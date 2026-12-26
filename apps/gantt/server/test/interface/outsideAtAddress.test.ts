// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Somebody in no workspace at the address of one they came to, on a copy on its own machine (#766): told what is their
 * own there, as the copy's own address told them, and nothing of the workspace.
 *
 * @remarks
 * Called without a socket over the copy in memory of `test/waiting.ts`, where Omar is in neither workspace. On a server
 * an account in none stays nobody at a workspace's address (`noWorkspace.test.ts`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import { makeEmail } from '../factories.ts';
import { ACME, HOME, openAt, QUILLBROOK, said, type AnswerAt } from '../hostBrowser.ts';
import { makeSession, makeSignedIn } from '../signingIn.ts';
import { signInAt } from '../visiting.ts';
import { heldAs, holding, invited, madeMember, makeOmar, waitingCopy } from '../waiting.ts';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** The copy on its own machine, its browser signed in at every address as Omar, nothing entered, and as these after him. */
async function omarsCopy(...others: readonly SignedIn[]): Promise<Copy> {
  const copy = await waitingCopy({ on: 'machine' });
  holding(
    copy,
    HOME,
    [makeOmar(), ...others].map((account) => heldAs(copy, account, { entered: [] })),
  );
  await copy.browser.ask(`${HOME}/api/workspaces`);
  return copy;
}

/** Who the browser is told it is at Acme's address. */
function sessionAtAcme({ browser }: Copy): Promise<AnswerAt> {
  return browser.ask(`${ACME}/api/session`);
}

test('AC3: at a workspace’s address one in no workspace is told so, with the ways on and nothing of the workspace', async () => {
  const { status, body } = await sessionAtAcme(await omarsCopy());
  const told = { error: 'This account is in no workspace', reason: 'no-workspace', add: true, home: HOME };
  const account = { name: 'Omar', email: makeEmail('omar') };
  assert.deepEqual([status, body], [403, { ...told, account, ways: ['google', 'name'], names: [] }]);
});

test('AC3: there they make their first workspace, own it and open it', async () => {
  const copy = await omarsCopy();
  const made = await copy.browser.ask(`${ACME}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  assert.deepEqual([made.status, said(made).url], [201, 'https://studio.vikha.local']);
  assert.equal(await openAt(copy.browser, 'https://studio.vikha.local'), 'Studio');
});

test('AC3: there they see the invitation that waits for them and accept it', async () => {
  const copy = await omarsCopy();
  await invited(copy, 'quill-1');
  const waiting = said(await copy.browser.ask(`${ACME}/api/invitations`)).invitations;
  const body = { workspace: 'quill-1', email: makeEmail('omar') };
  const joined = await copy.browser.ask(`${ACME}/api/invitations/accept-open`, { method: 'POST', body });
  assert.deepEqual([waiting.map(({ workspace }) => workspace.name), said(joined).url], [['Quillbrook'], QUILLBROOK]);
});

test('AC3: there they sign out, and the address shows its own sign-in again', async () => {
  const copy = await omarsCopy();
  const { status } = await copy.browser.ask(`${ACME}/api/sign-out`, { method: 'POST' });
  assert.deepEqual(
    [status, (await sessionAtAcme(copy)).status, copy.identities.ended],
    [204, 401, ['access-person-2']],
  );
});

test('AC3: a sign-in begun at a workspace’s address by one invited elsewhere ends on the start there', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await invited(copy, 'quill-1');
  const { to } = await signInAt(copy.browser, ACME, '/workspace/delete');
  assert.deepEqual([to, said(await sessionAtAcme(copy)).reason], ['/', 'no-workspace']);
});

test('AC3: a sign-in that let nobody in says why at the workspace’s address it began at', async () => {
  const { browser } = await waitingCopy({ on: 'machine' });
  const reason = `${makeEmail('omar')} may not sign in to this copy; ask its owner to add you`;
  assert.equal((await signInAt(browser, ACME)).to, `/?signIn=${encodeURIComponent(reason)}`);
});

test('AC3: what is the workspace’s own stays closed to them, as to nobody', async () => {
  const { browser } = await omarsCopy();
  const { status, body } = await browser.ask(`${ACME}/api/plan`);
  assert.deepEqual([status, body], [401, { error: 'Sign in first' }]);
});

test('AC3: one in another workspace is told they are not in this one, whoever in none is signed in beside them', async () => {
  const copy = await omarsCopy(makeSignedIn({ id: 'person-3', email: makeEmail('nadia'), name: 'Nadia' }));
  assert.equal(said(await sessionAtAcme(copy)).reason, 'not-a-member');
});

test('AC3: one in the workspace opens it, whoever in none is signed in beside them', async () => {
  const copy = await omarsCopy(makeSignedIn());
  assert.equal(said(await sessionAtAcme(copy)).person?.name, 'Dana');
});

test('AC3: one in the workspace who opened it before is asked about alone', async () => {
  const copy = await omarsCopy(makeSignedIn());
  await sessionAtAcme(copy);
  const before = copy.identities.checked.length;
  await sessionAtAcme(copy);
  assert.deepEqual(copy.identities.checked.slice(before), ['access-person-1']);
});

test('AC3: once let in to the workspace they open it at its address with the sign-in they had', async () => {
  const copy = await omarsCopy();
  const before = said(await sessionAtAcme(copy)).reason;
  await madeMember(copy);
  assert.deepEqual([before, said(await sessionAtAcme(copy)).person?.name], ['no-workspace', 'Omar']);
});

test('AC3: their token is checked once there, and a session renewed on the way is kept', async () => {
  const copy = await omarsCopy();
  copy.identities.live.delete('access-person-2');
  copy.identities.renewals.set('refresh-person-2', makeSession({ access: 'access-2', refresh: 'refresh-2' }));
  const first = said(await sessionAtAcme(copy)).reason;
  const checked = copy.identities.checked.length;
  assert.deepEqual([first, said(await sessionAtAcme(copy)).reason], ['no-workspace', 'no-workspace']);
  assert.equal(copy.identities.checked.length - checked, 1);
});

test('AC3: a name the copy keeps that is in no workspace is told so at a workspace’s address too', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await copy.browser.ask(`${HOME}/api/who`, { method: 'POST', body: { name: 'Ola' } });
  const { status, body } = await sessionAtAcme(copy);
  assert.equal(status, 403);
  assert.partialDeepStrictEqual(body, { reason: 'no-workspace', account: { name: 'Ola', email: null }, add: true });
});
