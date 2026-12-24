// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations that wait for an address over a copy in memory (#388): listed with who invited while they are open,
 * and joined with by the address alone, once.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { makeInvitee, makeInviting } from '../inviting.ts';
import { makeSignedIn } from '../signingIn.ts';

/** Omar's address. */
const OMAR = makeEmail('omar');

/** What an accept of an invitation used already is told. */
const USED = 'InvitationRefused: This invitation was used already; sign in as usual, or ask for a new one';

/** Dana's copy with Omar invited into Acme, and what is behind it. */
async function makeInvited(): ReturnType<typeof makeInviting> {
  const inviting = await makeInviting();
  await inviting.invitations.invite(makeSignedIn(), makeInvitee());
  return inviting;
}

/** The names of the workspaces that wait for this address. */
async function waitingFor({ invitations }: Awaited<ReturnType<typeof makeInviting>>, email = OMAR): Promise<string[]> {
  return (await invitations.openTo(email)).map(({ workspace }) => workspace.name);
}

test('AC3: an open invitation waits for its address, in any case, with its workspace, the icon and who invited', async () => {
  const { invitations, store } = await makeInvited();
  store.shown.set('workspace-1', { name: 'Acme', logo: 'data:image/png;base64,QQ==' });
  const workspace = { id: 'workspace-1', name: 'Acme' };
  const shown = { workspace, logo: 'data:image/png;base64,QQ==', by: 'Dana', email: OMAR };
  assert.deepEqual(await invitations.openTo(makeEmail('Omar')), [shown]);
  assert.deepEqual(
    [await invitations.hasOpen(makeEmail('Omar')), await invitations.hasOpen(makeEmail('lina'))],
    [true, false],
  );
});

test('AC3: an invitation to another address, one used and one that ran out wait for nobody', async () => {
  const [invited, used, late] = [await makeInvited(), await makeInvited(), await makeInvited()];
  await used.invitations.join('secret-1', OMAR);
  late.moment.at += 604_800;
  assert.deepEqual(
    [await waitingFor(invited, makeEmail('lina')), await waitingFor(used), await waitingFor(late)],
    [[], [], []],
  );
});

test('AC3: of an invitation sent twice the newer waits, and none once its person is marked as left', async () => {
  const invited = await makeInvited();
  await invited.invitations.invite(makeSignedIn(), makeInvitee());
  const twice = await waitingFor(invited);
  const left = workspaceMember({ email: OMAR, person: null, role: 'member', state: 'left' });
  await invited.team.change(makeEmail(), left, '');
  assert.deepEqual([twice, await waitingFor(invited)], [['Acme'], []]);
});

test('AC3: Omar joins by his address, in any case, with the role kept for him, and the invitation waits no more', async () => {
  const invited = await makeInvited();
  const joined = await invited.invitations.joinOpen('workspace-1', makeEmail('Omar'));
  const omar = await invited.team.memberOf(OMAR);
  assert.deepEqual(
    [joined.workspace, omar?.state, omar?.role, await waitingFor(invited)],
    [{ id: 'workspace-1', name: 'Acme' }, 'active', 'member', []],
  );
});

test('AC3: of two accepts at once one gets in, and the other is told the invitation was used', async () => {
  const { invitations } = await makeInvited();
  const accept = (): Promise<string> => invitations.joinOpen('workspace-1', OMAR).then(() => 'in', String);
  const told = await Promise.all([accept(), accept()]);
  assert.deepEqual(told.sort(), [USED, 'in']);
});

test('AC3: an accept that finds nothing to use up is refused even when the invitation reads as open', async () => {
  const { invitations, store } = await makeInvited();
  store.redeemOpen = () => Promise.resolve(false);
  await assert.rejects(invitations.joinOpen('workspace-1', OMAR), { why: 'used' });
});

test('AC3: an accept of an invitation withdrawn just before it is used up is refused as withdrawn', async () => {
  const { invitations, store, team } = await makeInvited();
  const left = workspaceMember({ email: OMAR, person: null, role: 'member', state: 'left' });
  store.meanwhile = async () => {
    await team.change(makeEmail(), left, '');
  };
  await assert.rejects(invitations.joinOpen('workspace-1', OMAR), { why: 'withdrawn' });
});

test('AC3: an accept is unknown where the workspace invited nobody by that address', async () => {
  const { invitations, team } = await makeInvited();
  await assert.rejects(invitations.joinOpen('workspace-1', makeEmail('lina')), { why: 'unknown' });
  await assert.rejects(invitations.joinOpen('workspace-2', OMAR), { why: 'unknown' });
  assert.equal((await team.memberOf(OMAR))?.state, 'invited');
});

test('AC3: an accept of an invitation used, withdrawn or run out is refused for that reason', async () => {
  const [used, left, late] = [await makeInvited(), await makeInvited(), await makeInvited()];
  await used.invitations.joinOpen('workspace-1', OMAR);
  const member = workspaceMember({ email: OMAR, person: null, role: 'member', state: 'left' });
  await left.team.change(makeEmail(), member, '');
  late.moment.at += 604_800;
  await assert.rejects(used.invitations.joinOpen('workspace-1', OMAR), { why: 'used' });
  await assert.rejects(left.invitations.joinOpen('workspace-1', OMAR), { why: 'withdrawn' });
  await assert.rejects(late.invitations.joinOpen('workspace-1', OMAR), { why: 'expired' });
});
