// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Inviting from «Team and access», and what the invitation's page shows whoever opens it: what the link opens, joining
 * for the person already signed in with the invited address, and why it lets nobody in.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  InvitationRefusedError,
  inviting,
  joinWith,
  openInvitation,
  type InvitationShown,
} from '../../../src/application/invitation.ts';
import type { SignedInPerson } from '../../../src/application/session.ts';
import { outcomesOf } from '../../calls.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeInvitations, LINK, makeOpenInvitation } from '../../inviting.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** What GanttApp says beside an invitation: who sends it. */
const BY = { by: 'dev-1' };

/** The server's refusal of a link that lets nobody in any more. */
const USED = new InvitationRefusedError('This invitation was used already', true);

/** The page opened with `token-1` by this person, its reads answered by `fake`. */
async function opened(
  fake: ReturnType<typeof fakeInvitations>,
  person: SignedInPerson | null,
  refusal: string | null = null,
): Promise<{ readonly shown: InvitationShown; readonly reports: ReturnType<typeof reporter>['reports'] }> {
  const heard = reporter();
  const shown = await openInvitation({ server: fake.server, reporter: heard }, { token: 'token-1', refusal }, person);
  return { shown, reports: heard.reports };
}

/** «Invite» and «Send again» on 3 December over this fake server, and what is reported. */
function makeInviting(fake: ReturnType<typeof fakeInvitations>) {
  const heard = reporter();
  return { ...inviting({ server: fake.server, reporter: heard }, '2026-12-03'), reports: heard.reports };
}

/** How GanttApp lists somebody invited on 3 December by `dev-1`, their link good until the 10th. */
function makeListed(email: string): object {
  const row = { person: null, email, role: 'member', state: 'invited', by: 'dev-1' };
  return { ...row, invited: '2026-12-03', until: '2026-12-10', link: LINK };
}

void test('AC1: everybody invited is listed as invited today, each with their link and its last day', async () => {
  const fake = fakeInvitations();
  const { onInvite, reports } = makeInviting(fake);
  const emails = [makeEmail('omar'), makeEmail('nadia')];
  assert.deepEqual(await onInvite({ emails, role: 'member' }, BY), emails.map(makeListed));
  const sent = emails.map((email) => `invite ${email} ${email} member`);
  assert.deepEqual([fake.steps, reports], [sent, []]);
});

void test('AC1: sending again invites the same person anew; one with no e-mail is sent nothing', async () => {
  const fake = fakeInvitations();
  const { onInviteAgain } = makeInviting(fake);
  const member = { person: null, role: 'member', state: 'invited' } as const;
  assert.deepEqual(await onInviteAgain({ ...member, email: makeEmail('omar') }, BY), makeListed(makeEmail('omar')));
  await assert.rejects(onInviteAgain(member, BY), { message: 'They have no e-mail to be invited by' });
  assert.deepEqual(fake.steps, ['invite omar@acme.example omar@acme.example member']);
});

void test('AC7: a refused invitation stops the rest and says why; only a failure of the server is reported', async () => {
  const refused = fakeInvitations({
    invite: new InvitationRefusedError('This person is in the workspace already', false),
  });
  const failed = fakeInvitations({ invite: new Error('HTTP 500') });
  const asked = { emails: [makeEmail('omar'), makeEmail('nadia')], role: 'member' } as const;
  const [first, second] = [makeInviting(refused), makeInviting(failed)];
  const told = await outcomesOf([first, second], ({ onInvite }) =>
    onInvite({ ...asked, emails: [...asked.emails] }, BY),
  );
  assert.deepEqual(told, ['This person is in the workspace already', 'HTTP 500']);
  assert.deepEqual(
    [refused.steps.length, first.reports, second.reports],
    [1, [], [['HTTP 500', { action: 'invite a person' }]]],
  );
});

void test('AC2: whoever is not signed in sees what the link opens, and joins only by signing in', async () => {
  const fake = fakeInvitations();
  const { shown, reports } = await opened(fake, null);
  assert.deepEqual(shown, { invitation: makeOpenInvitation(), refusal: null, canJoin: false });
  assert.deepEqual([fake.steps, reports], [['read token-1'], []]);
});

void test('AC3: a person signed in with the invited address, in any case, can join at once', async () => {
  const { shown } = await opened(fakeInvitations(), makeSignedInPerson({ email: makeEmail('Omar') }));
  assert.equal(shown.canJoin, true);
});

void test('AC6: one signed in with another address, or entered by a name, is to sign in with the invited one', async () => {
  const people = [makeSignedInPerson(), makeSignedInPerson({ email: null })];
  const pages = await Promise.all(people.map((person) => opened(fakeInvitations(), person)));
  assert.deepEqual(
    pages.map(({ shown }) => [shown.canJoin, shown.invitation?.email]),
    [
      [false, 'omar@acme.example'],
      [false, 'omar@acme.example'],
    ],
  );
});

void test('AC6: after a refused sign-in its reason shows beside the invitation, which asks for the sign-in again', async () => {
  const refusal = 'This invitation is for another address';
  const { shown } = await opened(fakeInvitations(), makeSignedInPerson({ email: makeEmail('omar') }), refusal);
  assert.deepEqual(shown, { invitation: makeOpenInvitation(), refusal, canJoin: false });
});

void test('AC5: a link that opens nothing says why in the server’s words, and is no fault of the page', async () => {
  const { shown, reports } = await opened(fakeInvitations({ read: USED }), null);
  assert.deepEqual(shown, { invitation: null, refusal: 'This invitation was used already', canJoin: false });
  assert.deepEqual(reports, []);
});

void test('AC4: the reason a sign-in was refused stands over what the link says once it is no longer kept', async () => {
  const unknown = new InvitationRefusedError('This invitation link is not one of this copy', true);
  const { shown } = await opened(fakeInvitations({ read: unknown }), null, 'This invitation was used already');
  assert.equal(shown.refusal, 'This invitation was used already');
});

void test('AC5: an invitation the server failed to read is reported, and the person is told to open the link again', async () => {
  const { shown, reports } = await opened(fakeInvitations({ read: new Error('HTTP 502') }), null);
  assert.deepEqual(
    [shown, reports],
    [
      { invitation: null, refusal: 'The invitation did not open; open its link again', canJoin: false },
      [['HTTP 502', { action: 'read the invitation' }]],
    ],
  );
});

/** What joining with Omar's invitation came to, the server answering it so. */
async function joined(accept?: Error): Promise<readonly [InvitationShown | null, string[], unknown[]]> {
  const [fake, heard] = [fakeInvitations(accept === undefined ? {} : { accept }), reporter()];
  const shown = await joinWith({ server: fake.server, reporter: heard }, makeOpenInvitation());
  return [shown, fake.steps, heard.reports];
}

void test('AC3: joining leaves nothing more to show', async () => {
  assert.deepEqual(await joined(), [null, ['accept'], []]);
});

void test('AC4: a link another browser used first is gone, and says so', async () => {
  const over = { invitation: null, refusal: 'This invitation was used already', canJoin: false };
  assert.deepEqual(await joined(USED), [over, ['accept'], []]);
});

void test('AC6: a join refused for the address keeps the invitation for the sign-in that can', async () => {
  const [shown] = await joined(new InvitationRefusedError('This invitation is for another address', false));
  const refusal = 'This invitation is for another address';
  assert.deepEqual(shown, { invitation: makeOpenInvitation(), refusal, canJoin: false });
});

void test('AC3: a join the server failed is reported, and the person may try again', async () => {
  const again = { invitation: makeOpenInvitation(), refusal: 'Joining failed; try again', canJoin: false };
  assert.deepEqual(await joined(new Error('HTTP 500')), [
    again,
    ['accept'],
    [['HTTP 500', { action: 'join by an invitation' }]],
  ]);
});
