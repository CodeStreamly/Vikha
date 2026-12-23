// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invitations' factories in `test/inviting.ts`: their defaults written out, fresh each call, one field overridden. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeInvitedMember, makeOpenInvitation } from '../inviting.ts';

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

void test('an override changes its field alone, and each call is a fresh object', () => {
  assert.deepEqual(makeOpenInvitation({ role: 'finance' }), { ...makeOpenInvitation(), role: 'finance' });
  assert.deepEqual(makeInvitedMember({ role: 'client' }), { ...makeInvitedMember(), role: 'client' });
  assert.notEqual(makeInvitedMember().access, makeInvitedMember().access);
});
