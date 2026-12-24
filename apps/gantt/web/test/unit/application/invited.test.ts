// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an invitation's link shows whoever opens it (#246, #461): joining for the person signed in with the invited
 * address, the sign-in for somebody with no account here, and why it lets nobody in, or not them.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvitationRefusedError } from '../../../src/application/invitation.ts';
import {
  joinWith,
  openInvitation,
  type Account,
  type Arrival,
  type InvitationShown,
} from '../../../src/application/invited.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeInvitations, makeOpenInvitation } from '../../inviting.ts';

/** The server's refusal of a link somebody joined with. */
const USED = new InvitationRefusedError('This invitation was used already', 'used');

/** The account of this name, signed in. */
function makeAccount(name = 'Omar'): Account {
  return { name, email: makeEmail(name) };
}

/** What a person met: what the page shows them, what the server was asked and what was reported. */
interface Met {
  readonly shown: InvitationShown | null;
  readonly steps: string[];
  readonly reports: unknown[];
}

/** The page opened by the link with `token-1`, unless `arrived` says otherwise, by this account or nobody. */
async function opened(account: Account | null, read?: Error, arrived: Partial<Arrival> = {}): Promise<Met> {
  const [fake, heard] = [fakeInvitations(read === undefined ? {} : { read }), reporter()];
  const arrival = { token: 'token-1', refused: null, ...arrived };
  const shown = await openInvitation({ server: fake.server, reporter: heard }, arrival, account);
  return { shown, steps: fake.steps, reports: heard.reports };
}

/** What joining as Omar came to, the server answering it so. */
async function joined(accept?: Error): Promise<Met> {
  const [fake, heard] = [fakeInvitations(accept === undefined ? {} : { accept }), reporter()];
  const shown = await joinWith({ server: fake.server, reporter: heard }, makeAccount());
  return { shown, steps: fake.steps, reports: heard.reports };
}

void test('AC1: a person signed in with the invited address, in any case, is shown the invitation to join as themselves', async () => {
  const { shown, steps, reports } = await opened(makeAccount());
  const join = { kind: 'join', invitation: makeOpenInvitation(), account: makeAccount(), told: null };
  assert.deepEqual([shown, steps, reports], [join, ['read token-1'], []]);
});

void test('whoever is signed in with no account sees what the link opens, and joins only by signing in', async () => {
  const { shown, steps, reports } = await opened(null);
  const signIn = { kind: 'signIn', invitation: makeOpenInvitation(), told: null };
  assert.deepEqual([shown, steps, reports], [signIn, ['read token-1'], []]);
});

void test('AC3: one signed in with another address is told so, and with which', async () => {
  const { shown } = await opened(makeAccount('Dana'));
  assert.deepEqual(shown, { kind: 'refused', why: 'otherAddress', account: makeAccount('Dana'), told: null });
});

void test('AC3: a link that lets nobody in says why by the server’s word, and is no fault of the page', async () => {
  const [omar, nobody] = [await opened(makeAccount(), USED), await opened(null, USED)];
  const refused = { kind: 'refused', why: 'used', told: 'This invitation was used already' };
  assert.deepEqual(
    [omar.shown, nobody.shown, omar.reports],
    [{ ...refused, account: makeAccount() }, { ...refused, account: null }, []],
  );
});

void test('a refusal the server gives no word for is said by its sentence', async () => {
  const { shown } = await opened(null, new InvitationRefusedError('Not Found', null));
  assert.deepEqual(shown, { kind: 'refused', why: 'other', account: null, told: 'Not Found' });
});

void test('an invitation the server failed to read is reported, and the person is told to open the link again', async () => {
  const { shown, reports } = await opened(null, new Error('HTTP 502'));
  const told = 'The invitation did not open; open its link again';
  assert.deepEqual(shown, { kind: 'refused', why: 'other', account: null, told });
  assert.deepEqual(reports, [['HTTP 502', { action: 'read the invitation' }]]);
});

void test('AC3: a sign-in the invitation refused says why, of the account that tried, and asks the server nothing', async () => {
  const refused = { told: 'It is for another address', why: 'otherAddress', account: makeEmail('lina') };
  const { shown, steps } = await opened(makeAccount(), undefined, { token: null, refused });
  const lina = { name: null, email: makeEmail('lina') };
  assert.deepEqual([shown, steps], [{ kind: 'refused', why: refused.why, account: lina, told: refused.told }, []]);
});

void test('AC3: a link used while its person signed in says so of nobody but who is signed in', async () => {
  const refused = { told: 'It was used', why: 'used', account: null };
  const [dana, nobody] = [
    await opened(makeAccount('Dana'), undefined, { refused }),
    await opened(null, undefined, { refused }),
  ];
  assert.deepEqual(
    [dana, nobody].map(({ shown }) => shown),
    [makeAccount('Dana'), null].map((account) => ({ kind: 'refused', why: 'used', account, told: 'It was used' })),
  );
});

void test('AC2: a sign-in that failed on its own leaves the invitation open, its reason beside it', async () => {
  const arrived = { token: null, refused: { told: 'The sign-in expired', why: null, account: null } };
  const people = [null, makeAccount(), makeAccount('Dana')];
  const met = await Promise.all(people.map((account) => opened(account, undefined, arrived)));
  assert.deepEqual(
    met.map(({ shown, steps }) => [shown?.kind, shown?.kind === undefined ? null : shown.told, steps]),
    ['signIn', 'join', 'refused'].map((kind) => [kind, 'The sign-in expired', ['read the one kept']]),
  );
});

void test('AC1: joining leaves nothing more to show', async () => {
  assert.deepEqual(await joined(), { shown: null, steps: ['accept'], reports: [] });
});

void test('AC3: a link another browser used first says so in place of the invitation', async () => {
  const { shown, reports } = await joined(USED);
  const used = { kind: 'refused', why: 'used', account: makeAccount(), told: 'This invitation was used already' };
  assert.deepEqual([shown, reports], [used, []]);
});

void test('AC1: a join that failed otherwise rejects, so the person may try again; only the server’s fault is reported', async () => {
  const [lost, asked] = [new Error('HTTP 500'), new InvitationRefusedError('Sign in first', null)];
  await assert.rejects(joined(lost), lost);
  await assert.rejects(joined(asked), asked);
  const [fake, heard] = [fakeInvitations({ accept: lost }), reporter()];
  await assert.rejects(joinWith({ server: fake.server, reporter: heard }, makeAccount()), lost);
  assert.deepEqual(heard.reports, [['HTTP 500', { action: 'join by an invitation' }]]);
});
