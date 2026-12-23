// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rules of an invitation: its link keeps the token out of what a browser sends, it lives seven days, a used,
 * replaced or expired one opens nothing and says why, and whom a person may invite.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import {
  INVITED_FOR,
  invitationLink,
  invitedMember,
  openInvitation,
  type KeptInvitation,
} from '../../src/domain/invitation.ts';
import type { Roster } from '../../src/domain/members.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeInvitee, makeKeptInvitation } from '../inviting.ts';

/** Acme's people: Nadia owns it, Dana is on the team, and these are kept. */
function makeRoster(kept: Roster['kept'] = []): Roster {
  return { owner: makeEmail('nadia'), team: teamFrom(makeSeedTeam()), kept };
}

test('AC1: the link is the invitation’s page with the token as its fragment, and lives seven days', () => {
  assert.deepEqual(
    [invitationLink('https://vikha.local', 'token-1'), INVITED_FOR],
    ['https://vikha.local/invite#token-1', 604_800],
  );
});

test('AC1: the invited member is kept invited, by their lower-case email, as the person of the team they are', () => {
  const off = invitedMember(makeRoster(), makeEmail('nadia'), makeInvitee({ email: makeEmail('Omar') }));
  const left = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', state: 'left' });
  const back = invitedMember(makeRoster([left]), makeEmail('nadia'), makeInvitee({ email: makeEmail() }));
  assert.deepEqual(
    [off, back],
    [
      workspaceMember({ email: makeEmail('omar'), person: null, role: 'member', state: 'invited' }),
      workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'member', state: 'invited' }),
    ],
  );
});

test('AC2: an open invitation opens until its last second', () => {
  assert.equal(openInvitation(makeKeptInvitation(), 1999).workspace.name, 'Acme');
});

/** What each invitation that lets nobody in says, by why. */
const CLOSED: readonly (readonly [string, KeptInvitation | null, string])[] = [
  ['AC5: one the copy does not know', null, 'This invitation link is not one of this copy; ask for a new one'],
  [
    'AC4: a used one, its person in',
    makeKeptInvitation({ isUsed: true, state: 'active' }),
    'This invitation was used already; sign in as usual, or ask for a new one',
  ],
  [
    'AC5: one a newer took the place of',
    makeKeptInvitation({ isWithdrawn: true }),
    'This invitation is no longer open; ask for a new one',
  ],
  [
    'AC5: one whose person was marked as left',
    makeKeptInvitation({ state: 'left' }),
    'This invitation is no longer open; ask for a new one',
  ],
  [
    'AC5: one at the second it runs out',
    makeKeptInvitation({ expiresAt: 1500 }),
    'This invitation ran out; ask for a new one',
  ],
];

for (const [which, kept, message] of CLOSED) {
  test(`${which} opens nothing, and says why`, () => {
    assert.throws(() => openInvitation(kept, 1500), { name: 'InvitationRefused', message });
  });
}

test('AC7: somebody who may not edit the team invites nobody', () => {
  assert.throws(() => invitedMember(makeRoster(), makeEmail(), makeInvitee()), { name: 'NotAllowedError' });
});

test('AC7: a manager gives no more than they hold: nobody is invited as the owner', () => {
  const dana = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager' });
  assert.throws(() => invitedMember(makeRoster([dana]), makeEmail(), makeInvitee({ role: 'owner' })), {
    name: 'NotAllowedError',
  });
});

test('AC7: somebody in the workspace already is not invited again', () => {
  const again = makeInvitee({ email: makeEmail() });
  assert.throws(() => invitedMember(makeRoster(), makeEmail('nadia'), again), {
    name: 'RefusedError',
    message: 'This person is in the workspace already',
  });
});
