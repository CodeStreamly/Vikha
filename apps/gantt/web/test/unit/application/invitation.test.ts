// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Inviting from «Team and access»: everybody asked for, each with their link, and why somebody is not invited. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceMember } from '../../../../design-system/index.d.ts';
import { InvitationRefusedError, inviting } from '../../../src/application/invitation.ts';
import { readingOf } from '../../../src/application/rolesKept.ts';
import { outcomesOf } from '../../calls.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeInvitations, LINK, makeAsked } from '../../inviting.ts';

const { GanttRoles } = await openDesignSystem();

/** What GanttApp says beside an invitation: who sends it. */
const BY = { by: 'dev-1' };

/** «Invite» and «Send again» on 3 December over this fake server, and what is reported. */
function makeInviting(fake: ReturnType<typeof fakeInvitations>) {
  const heard = reporter();
  const ports = { server: fake.server, reporter: heard, roles: readingOf(GanttRoles) };
  return { ...inviting(ports, '2026-12-03'), reports: heard.reports };
}

/** How GanttApp lists somebody invited on 3 December by `dev-1`, their link good until the 10th. */
function makeListed(email: string, access: object = {}): object {
  const row = { person: null, email, role: 'member', access, state: 'invited', by: 'dev-1' };
  return { ...row, invited: '2026-12-03', until: '2026-12-10', link: LINK };
}

/** A member's access to every project, as it is sent. */
const EVERY_PROJECT = '{"role":"member","access":{"projects":"all"}}';

/** The member an invitation's form starts from: nobody yet, with nothing given. */
function makeNobody(): WorkspaceMember {
  return { person: null, role: 'member', state: 'invited' };
}

void test('AC1: everybody invited is listed as invited today, each with their link and its last day', async () => {
  const fake = fakeInvitations();
  const { onInvite, reports } = makeInviting(fake);
  const emails = [makeEmail('omar'), makeEmail('nadia')];
  const listed = ['omar', 'nadia'].map((name) => makeListed(makeEmail(name), { projects: 'all' }));
  assert.deepEqual(await onInvite(makeAsked(emails), BY), listed);
  const sent = ['omar', 'nadia'].map((name) => `invite ${name}@acme.example ${name}@acme.example ${EVERY_PROJECT}`);
  assert.deepEqual([fake.steps, reports], [sent, []]);
});

void test('the role and the projects chosen in the form go with the invitation; what cannot be kept invites nobody', async () => {
  const fake = fakeInvitations();
  const { onInvite, reports } = makeInviting(fake);
  const { roles = [], except = [] } = GanttRoles.edit.give(
    {},
    makeNobody(),
    [{ role: 'finance', projects: ['pier'] }],
    [],
  );
  await onInvite(makeAsked([makeEmail('omar')], { roles, except }), BY);
  const sponsor = makeAsked([makeEmail('nadia')], { roles: [{ role: 'sponsor', projects: 'all' }] });
  await assert.rejects(onInvite(sponsor, BY), { name: 'NotKeptError' });
  const sent = `invite ${makeEmail('omar')} ${makeEmail('omar')} {"role":"finance","access":{"projects":["pier"]}}`;
  assert.deepEqual([fake.steps, reports], [[sent], []]);
});

void test('AC1: sending again invites the same person anew; one with no e-mail is sent nothing', async () => {
  const fake = fakeInvitations();
  const { onInviteAgain } = makeInviting(fake);
  const member = { person: null, role: 'member', state: 'invited' } as const;
  assert.deepEqual(await onInviteAgain({ ...member, email: makeEmail('omar') }, BY), makeListed(makeEmail('omar')));
  await assert.rejects(onInviteAgain(member, BY), { message: 'They have no e-mail to be invited by' });
  assert.deepEqual(fake.steps, ['invite omar@acme.example omar@acme.example null']);
});

void test('AC7: a refused invitation stops the rest and says why; only a failure of the server is reported', async () => {
  const refused = fakeInvitations({
    invite: new InvitationRefusedError('This person is in the workspace already', null),
  });
  const failed = fakeInvitations({ invite: new Error('HTTP 500') });
  const emails = [makeEmail('omar'), makeEmail('nadia')];
  const [first, second] = [makeInviting(refused), makeInviting(failed)];
  const told = await outcomesOf([first, second], ({ onInvite }) => onInvite(makeAsked(emails), BY));
  assert.deepEqual(told, ['This person is in the workspace already', 'HTTP 500']);
  assert.deepEqual(
    [refused.steps.length, first.reports, second.reports],
    [1, [], [['HTTP 500', { action: 'invite a person' }]]],
  );
});
