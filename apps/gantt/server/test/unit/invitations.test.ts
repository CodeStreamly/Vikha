// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Inviting and joining over a copy in memory: the token is handed out once and kept as its digest, joining takes the
 * invited address and happens once, and a request that got there first is told apart from an open invitation.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { InvitationService } from '../../src/application/invitations.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { CountingSecrets, StoppedMoment } from '../access.ts';
import { makeOwnRole } from '../changingRoles.ts';
import { openCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { makeInvitee, makeInviting, MemoryInvitations } from '../inviting.ts';
import { makeSignedIn } from '../signingIn.ts';

/** Dana's copy with Omar invited: his token is `secret-1`. */
async function makeInvited(): ReturnType<typeof makeInviting> {
  const inviting = await makeInviting();
  await inviting.invitations.invite(makeSignedIn(), makeInvitee());
  return inviting;
}

test('AC1: the invitation is kept by its digest alone, with who invited whom, for seven days', async () => {
  const { invitations, store } = await makeInviting();
  const asker = makeSignedIn({ email: makeEmail('Dana') });
  const sent = await invitations.invite(asker, makeInvitee());
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'member', state: 'invited' });
  assert.deepEqual(sent, { member, address: 'acme', token: 'secret-1', expiresAt: 1_800_604_800 });
  const told = { email: makeEmail('omar'), by: makeEmail(), note: 'Invited by a link' };
  const [name, byName, expiresAt] = ['Omar Reed', 'Dana', 1_800_604_800];
  assert.deepEqual(
    store.held.map(({ sent: { change, ...one }, ...held }) => [
      held.workspace,
      one,
      change.email,
      change.by,
      change.note,
    ]),
    [['workspace-1', { ...{ digest: 'sha:secret-1', name, byName }, expiresAt }, told.email, told.by, told.note]],
  );
});

test('AC1: an invitation from somebody called by their address says what stands before its @', async () => {
  const { invitations, store } = await makeInviting();
  await invitations.invite(makeSignedIn({ name: makeSignedIn().email }), makeInvitee());
  assert.deepEqual(
    store.held.map(({ sent }) => sent.byName),
    ['dana'],
  );
});

test('AC2: opening shows the role as set now and uses nothing up', async () => {
  const { invitations, team } = await makeInvited();
  const omar = workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance', state: 'invited' });
  await team.change(makeEmail(), omar, 'books the invoices');
  const [first, second] = [await invitations.open('secret-1'), await invitations.open('secret-1')];
  assert.deepEqual([first.role, first.by, first.name, second], ['finance', 'Dana', 'Omar Reed', first]);
});

test('AC3: Omar joins with the role kept for him, by his address in any case', async () => {
  const { invitations, team } = await makeInvited();
  const joined = await invitations.join('secret-1', makeEmail('Omar'));
  const omar = await team.memberOf(makeEmail('omar'));
  assert.deepEqual(
    [joined.workspace, omar?.state, omar?.role],
    [{ id: 'workspace-1', name: 'Acme' }, 'active', 'member'],
  );
});

test('AC4: of two joins at once one gets in, and the other is told the invitation was used', async () => {
  const { invitations } = await makeInvited();
  const join = () => invitations.join('secret-1', makeEmail('omar')).then(() => 'in', String);
  const told = await Promise.all([join(), join()]);
  const used = 'InvitationRefused: This invitation was used already; sign in as usual, or ask for a new one';
  assert.deepEqual(told.sort(), [used, 'in']);
});

test('AC4: a join that finds nothing to use up is refused even when the invitation reads as open', async () => {
  const { invitations, store } = await makeInvited();
  store.redeem = () => Promise.resolve(false);
  await assert.rejects(invitations.join('secret-1', makeEmail('omar')), { why: 'used' });
});

test('AC5: a newer invitation closes the one before, and one marked as left closes the newer', async () => {
  const { invitations, team } = await makeInvited();
  await invitations.invite(makeSignedIn(), makeInvitee());
  await assert.rejects(invitations.join('secret-1', makeEmail('omar')), { why: 'withdrawn' });
  const left = workspaceMember({ email: makeEmail('omar'), person: null, role: 'member', state: 'left' });
  await team.change(makeEmail(), left, '');
  await assert.rejects(invitations.join('secret-2', makeEmail('omar')), { why: 'withdrawn' });
});

test('AC5: seven days after it was sent an invitation lets nobody in', async () => {
  const { invitations, moment } = await makeInvited();
  moment.at += 604_800;
  await assert.rejects(invitations.join('secret-1', makeEmail('omar')), { why: 'expired' });
});

test('AC6: another address is refused and uses nothing up', async () => {
  const { invitations, team } = await makeInvited();
  await assert.rejects(invitations.join('secret-1', makeEmail('nadia')), { why: 'otherAddress' });
  assert.equal((await team.memberOf(makeEmail('omar')))?.state, 'invited');
  assert.equal((await invitations.join('secret-1', makeEmail('omar'))).email, makeEmail('omar'));
});

test('AC7: somebody who came in meanwhile is not invited again', async () => {
  const { invitations, store } = await makeInvited();
  store.meanwhile = async () => {
    await store.redeem('sha:secret-1', 1_800_000_000);
  };
  await assert.rejects(invitations.invite(makeSignedIn(), makeInvitee()), {
    name: 'RefusedError',
    message: 'This person is in the workspace already',
  });
});

test('AC7: a copy with no workspace invites nobody', async () => {
  const [members, moment] = [new MemoryMembers(), new StoppedMoment()];
  const team = new TeamAccess((await openCopy()).copy, members);
  const parts = { team, store: new MemoryInvitations(members), secrets: new CountingSecrets(), moment };
  await assert.rejects(new InvitationService(parts).invite(makeSignedIn(), makeInvitee()), {
    name: 'RefusedError',
    message: 'The copy holds no workspace',
  });
});

test('AC3: a failure that is no refusal of the invitation is thrown on, never told as one', async () => {
  const { invitations, store } = await makeInvited();
  store.withDigest = () => Promise.reject(new Error('The database is down'));
  await assert.rejects(invitations.entrance('secret-1'), { message: 'The database is down' });
});

test('AC6: signing in by a link admits the invited address alone, and that uses nothing up', async () => {
  const { invitations } = await makeInvited();
  const way = await invitations.entrance('secret-1');
  assert.ok(way.ok);
  const [omar, lina] = ['Omar', 'lina'].map((name) => makeSignedIn({ email: makeEmail(name) }));
  assert.ok(omar !== undefined && lina !== undefined);
  assert.equal(await way.admits(omar), null);
  const refused = await way.admits(lina);
  assert.deepEqual(
    [refused?.invitation, refused?.account, await way.enters(omar)],
    ['otherAddress', 'lina@acme.example', null],
  );
});

test('an invitation is judged on the roles kept as it is sent, so one names a role made a moment before', async () => {
  const { invitations, members, store } = await makeInviting();
  const given = { role: 'R-1', access: { projects: [] } };
  store.meanwhile = () => {
    members.held.push(makeOwnRole());
    return Promise.resolve();
  };
  const sent = await invitations.invite(makeSignedIn(), makeInvitee({ given }));
  assert.equal(sent.member.role, 'R-1');
});
