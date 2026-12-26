// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations' factories in `test/inviting.ts`: their defaults written out, fresh each call, one field overridden.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeEmail } from '../fixtures.ts';
import { makeAsked, makeInvitedMember, makeOpenInvitation, makeWaitingInvitation } from '../inviting.ts';

void test('an invitation is Omar’s to Acme as a member, by Dana, and he is kept as invited, off the team', () => {
  assert.deepEqual(makeOpenInvitation(), {
    workspace: 'Acme',
    email: 'omar@acme.example',
    role: 'member',
    by: 'Dana',
  });
  assert.deepEqual(makeInvitedMember(), {
    email: 'omar@acme.example',
    person: null,
    role: 'member',
    access: {},
    state: 'invited',
  });
});

void test('an invitation that waits is Omar’s to Acme (ws-1), which has no icon, by Dana', () => {
  assert.deepEqual(makeWaitingInvitation(), {
    ...{ workspace: { id: 'ws-1', name: 'Acme' }, logo: null },
    ...{ by: 'Dana', email: 'omar@acme.example' },
  });
});

void test('what «Invite» sends is its addresses as members of every project, with no exception, in a list of its own', () => {
  const emails = [makeEmail('omar')];
  const asked = makeAsked(emails);
  const roles = [{ role: 'member', projects: 'all' }];
  assert.deepEqual(asked, { emails: ['omar@acme.example'], role: 'member', roles, except: [] });
  assert.notEqual(asked.emails, emails);
});

void test('an override changes its field alone, and each call is a fresh object', () => {
  assert.deepEqual(makeOpenInvitation({ role: 'finance' }), { ...makeOpenInvitation(), role: 'finance' });
  assert.deepEqual(makeInvitedMember({ role: 'client' }), { ...makeInvitedMember(), role: 'client' });
  assert.deepEqual(makeWaitingInvitation({ by: 'Nadia' }), { ...makeWaitingInvitation(), by: 'Nadia' });
  assert.notEqual(makeInvitedMember().access, makeInvitedMember().access);
  assert.notEqual(makeWaitingInvitation().workspace, makeWaitingInvitation().workspace);
});
