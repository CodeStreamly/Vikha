// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations that wait for an account, over HTTP (#388): listed to the browser whose account proves the address,
 * accepted without the invitation's link, and nobody else's to see or to accept.
 *
 * @remarks
 * Called without a socket, as the router answers, over the copy in memory of `test/waiting.ts`.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { slotFor } from '../../src/interface/signIns.ts';
import { makeEmail } from '../factories.ts';
import { enterAt, HOME, openAt, said, type AnswerAt, type HostBrowser } from '../hostBrowser.ts';
import { makeSession, makeSignedIn } from '../signingIn.ts';
import { makeEntered, makeKeptSignIn, makeNameWay } from '../switching.ts';
import { signInAt } from '../visiting.ts';
import { makeKey } from '../workspaces.ts';
import {
  heldAs,
  holding,
  holdingLone,
  invited,
  madeMember,
  makeOmar,
  NET,
  omarsState,
  waitingCopy,
} from '../waiting.ts';

/** Omar's address. */
const OMAR = makeEmail('omar');
/** What somebody who is not signed in is answered. */
const UNSIGNED = [401, { error: 'Sign in first' }] as const;

/** What the browser is answered about the invitations that wait for it at this address. */
function waitingAt(browser: HostBrowser, origin = NET): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/invitations`);
}

/** Accept the invitation of this workspace for this address. */
function acceptAt(browser: HostBrowser, workspace = 'workspace-1', email = OMAR, origin = NET): Promise<AnswerAt> {
  return browser.ask(`${origin}/api/invitations/accept-open`, { method: 'POST', body: { workspace, email } });
}

/** Each answer's status beside its body. */
function told(answers: readonly AnswerAt[]): unknown[] {
  return answers.map(({ status, body }) => [status, body]);
}

/** The names of the workspaces that wait for the browser at this address. */
async function waitingNames(browser: HostBrowser, origin = NET): Promise<readonly unknown[]> {
  return said(await waitingAt(browser, origin)).invitations.map(({ workspace }) => workspace.name);
}

/** The copy with Omar invited into Acme and signed in at the copy's own address. */
async function omarWaits(): ReturnType<typeof waitingCopy> {
  const copy = await waitingCopy();
  await invited(copy);
  await signInAt(copy.browser, NET);
  return copy;
}

test('AC3: an account with only an invitation signs in and finds it, with the workspace and who invited', async () => {
  const copy = await waitingCopy();
  await invited(copy, 'quill-1');
  const { to } = await signInAt(copy.browser, NET);
  const workspace = { id: 'quill-1', name: 'Quillbrook' };
  const waiting = { workspace, logo: 'data:image/png;base64,QQ==', by: 'Dana', email: OMAR };
  const { status, body } = await waitingAt(copy.browser);
  assert.deepEqual([to, status, body], ['/', 200, { invitations: [waiting] }]);
});

test('AC3: accepting lets the account in, opens the workspace, keeps the day and uses the invitation up', async () => {
  const copy = await omarWaits();
  copy.named.first.calendar.demo = '2026-12-09';
  const { status, body } = await acceptAt(copy.browser);
  const url = 'https://acme.vikha.acme.example';
  assert.deepEqual([status, body], [200, { workspace: { id: 'workspace-1', name: 'Acme' }, url }]);
  const session = await copy.browser.ask(`${NET}/api/session`);
  assert.deepEqual(
    [session.status, said(session).person?.name, await openAt(copy.browser, NET), await waitingNames(copy.browser)],
    [200, 'Omar', 'Acme', []],
  );
  assert.deepEqual(
    [await omarsState(copy), await copy.named.visits.lastOf('workspace-1', OMAR)],
    ['active', '2026-12-09'],
  );
});

test('AC3: a person in one workspace signs in with none open, theirs and the invitation both listed', async () => {
  const copy = await waitingCopy();
  await madeMember(copy, 'quill-1');
  await invited(copy);
  await signInAt(copy.browser, NET);
  const rows = said(await copy.browser.ask(`${NET}/api/workspaces`)).workspaces;
  assert.deepEqual(
    [rows.map(({ name, current }) => [name, current]), await waitingNames(copy.browser)],
    [[['Quillbrook', false]], ['Acme']],
  );
});

test('AC3: a person in one workspace with no invitation has it open once signed in', async () => {
  const copy = await waitingCopy();
  await madeMember(copy, 'quill-1');
  await signInAt(copy.browser, NET);
  assert.deepEqual([await openAt(copy.browser, NET), await waitingNames(copy.browser)], ['Quillbrook', []]);
});

test('AC3: an address no account of the browser proves is refused, and its invitation still waits', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'workspace-1');
  const { status, body } = await acceptAt(copy.browser);
  const error = 'This invitation is for another address; sign in with the one it was sent to';
  assert.deepEqual([status, body], [403, { error, reason: 'otherAddress' }]);
  assert.deepEqual([await waitingNames(copy.browser), await omarsState(copy)], [[], 'invited']);
});

test('AC3: a name entered on the copy’s own machine has no invitation, and accepts none', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await invited(copy);
  await enterAt(copy.browser, HOME, 'Omar');
  const accept = await acceptAt(copy.browser, 'workspace-1', OMAR, HOME);
  assert.deepEqual(
    [(await waitingAt(copy.browser, HOME)).body, accept.status, said(accept).reason, await omarsState(copy)],
    [{ invitations: [] }, 403, 'otherAddress', 'invited'],
  );
});

test('AC3: a name with one workspace has it open at once, whatever is invited by the address made up for the name', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  const email = nameEmail('Omar');
  const member = workspaceMember({ email, person: null, role: 'member' });
  await copy.named.first.members.keep('quill-1', { member, by: makeEmail(), note: '' });
  await invited(copy, 'workspace-1', email);
  await enterAt(copy.browser, HOME, 'Omar');
  assert.equal(await openAt(copy.browser, HOME), 'Quillbrook');
});

test('AC3: a name another copy marked, or one kept on a copy on the internet, is nobody here', async () => {
  const [machine, net] = [await waitingCopy({ on: 'machine' }), await waitingCopy()];
  const elsewhere = { kind: 'name', name: 'Omar', mark: new Sealer(makeKey(9)).mark('Omar') } as const;
  const slot = slotFor('name', 'Omar');
  holding(machine, HOME, [makeKeptSignIn({ slot, way: elsewhere, entered: [] })]);
  holding(net, NET, [makeKeptSignIn({ slot, way: makeNameWay('Omar'), entered: [] })]);
  const answers = [await waitingAt(machine.browser, HOME), await waitingAt(net.browser)];
  assert.deepEqual(told(answers), [UNSIGNED, UNSIGNED]);
});

test('AC3: an account whose address nobody vouches for is nobody here, whatever its session', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  holding(copy, NET, [heldAs(copy, makeOmar({ emailVerified: false }), { entered: [] })]);
  const statuses = [(await waitingAt(copy.browser)).status, (await acceptAt(copy.browser)).status];
  assert.deepEqual([statuses, await omarsState(copy)], [[401, 401], 'invited']);
});

test('AC3: somebody not signed in sees no invitation and accepts none', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  const answers = [await waitingAt(copy.browser), await acceptAt(copy.browser)];
  assert.deepEqual(told(answers), [UNSIGNED, UNSIGNED]);
});

test('AC3: an accept of one used, of none kept there and of a malformed one is refused with its reason', async () => {
  const copy = await omarWaits();
  await acceptAt(copy.browser);
  const again = await acceptAt(copy.browser);
  const none = await acceptAt(copy.browser, 'quill-1');
  const malformed = await acceptAt(copy.browser, 'workspace-1', 'omar');
  assert.deepEqual(
    [again, none, malformed].map((answer) => [answer.status, said(answer).reason]),
    [
      [410, 'used'],
      [404, 'unknown'],
      [400, undefined],
    ],
  );
});

test('AC3: reading the invitations, or an accept refused, sets no cookie while no session was renewed', async () => {
  const [entered, signedIn] = [await waitingCopy({ on: 'machine' }), await omarWaits()];
  await enterAt(entered.browser, HOME, 'Omar');
  const before = await waitingCopy();
  holdingLone(before, makeOmar());
  const set = [entered, signedIn, before].map(({ browser }) => browser.set.length);
  const answers = [
    await waitingAt(entered.browser, HOME),
    await waitingAt(signedIn.browser),
    await waitingAt(before.browser),
    await acceptAt(signedIn.browser, 'quill-1'),
  ];
  assert.deepEqual(
    answers.map(({ status }) => status),
    [200, 200, 200, 404],
  );
  assert.deepEqual(
    [entered, signedIn, before].map(({ browser }) => browser.set.length),
    set,
  );
});

test('AC3: a session renewed while the invitations are read or accepted is kept', async () => {
  const copy = await omarWaits();
  copy.identities.live.delete('access-1');
  assert.deepEqual(await waitingNames(copy.browser), ['Acme']);
  copy.identities.live.delete('access-2');
  copy.identities.renewals.set('refresh-2', { access: 'access-3', refresh: 'refresh-3' });
  const statuses = [(await acceptAt(copy.browser)).status, (await copy.browser.ask(`${NET}/api/session`)).status];
  assert.deepEqual(statuses, [200, 200]);
});

test('AC3: another sign-in the workspace is moved out of stays signed in when its session is renewed on the way', async () => {
  const copy = await waitingCopy({ account: makeSignedIn() });
  await invited(copy);
  await invited(copy, 'quill-1', makeEmail());
  const entered = ['workspace-1', 'quill-1'].map((id) => makeEntered({ id }));
  holding(copy, NET, [heldAs(copy, makeSignedIn(), { entered }), heldAs(copy, makeOmar(), { entered: [] })]);
  copy.identities.live.delete('access-person-1');
  copy.identities.renewals.set('refresh-person-1', makeSession({ access: 'access-7', refresh: 'refresh-7' }));
  assert.equal((await acceptAt(copy.browser)).status, 200);
  assert.deepEqual(await waitingNames(copy.browser), ['Quillbrook']);
});

test('AC3: the workspace opens under the account that accepted, out of any other sign-in that entered it', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  const dana = heldAs(copy, makeSignedIn());
  holding(copy, NET, [dana, heldAs(copy, makeOmar(), { entered: [] })], 'workspace-1');
  await acceptAt(copy.browser);
  const { person } = said(await copy.browser.ask(`${NET}/api/session`));
  assert.deepEqual([person?.name, copy.identities.ended], ['Omar', ['access-person-1']]);
});

test('AC3: of three sign-ins the one the workspace is moved out of ends, and one with a workspace of its own stays', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  const nadia = makeSignedIn({ id: 'person-3', email: makeEmail('nadia'), name: 'Nadia' });
  const nadias = heldAs(copy, nadia, { entered: [makeEntered({ id: 'quill-1' })] });
  const held = [nadias, heldAs(copy, makeOmar(), { entered: [] }), heldAs(copy, makeSignedIn())];
  holding(copy, NET, held, 'workspace-1');
  await acceptAt(copy.browser);
  assert.deepEqual(copy.identities.ended, ['access-person-1']);
});

test('AC3: the workspace opens for whoever accepted in the lone session', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  holding(copy, NET, [heldAs(copy, makeSignedIn())], 'quill-1');
  holdingLone(copy, makeOmar());
  const { status } = await acceptAt(copy.browser);
  const { person } = said(await copy.browser.ask(`${NET}/api/session`));
  assert.deepEqual([status, person?.name, copy.identities.ended], [200, 'Omar', ['access-person-1']]);
});

test('AC3: a lone session stays signed in when it is renewed on the way', async () => {
  const copy = await waitingCopy();
  await invited(copy);
  holdingLone(copy, makeOmar());
  copy.browser.keep(new URL(NET).hostname, ['vikha_refresh=refresh-7; Path=/']);
  copy.identities.live.delete('access-person-2');
  copy.identities.renewals.set('refresh-7', makeSession({ access: 'access-8', refresh: 'refresh-8' }));
  assert.deepEqual([await waitingNames(copy.browser), await waitingNames(copy.browser)], [['Acme'], ['Acme']]);
});

test('an accept the database fails is a reported 500, never told as a refusal, and the invitation still waits', async () => {
  const copy = await omarWaits();
  copy.store.redeemOpen = () => Promise.reject(new Error('the database did not answer'));
  const { status, body } = await acceptAt(copy.browser);
  assert.partialDeepStrictEqual([status, body], [500, { error: 'Something went wrong on the server' }]);
  assert.deepEqual(
    [copy.reports.map(([error]) => String(error)), await omarsState(copy), await waitingNames(copy.browser)],
    [['Error: the database did not answer'], 'invited', ['Acme']],
  );
});

test('AC3: a person let in whose place ended before the answer is told the workspace, and no address of it', async () => {
  const copy = await omarWaits();
  copy.named.workspaces.memberIn = () => Promise.resolve(null);
  const { status, body } = await acceptAt(copy.browser);
  assert.deepEqual([status, body], [200, { workspace: { id: 'workspace-1', name: 'Acme' } }]);
});
