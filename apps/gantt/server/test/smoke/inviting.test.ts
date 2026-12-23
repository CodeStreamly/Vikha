// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invitation factories of `test/inviting.ts`: their defaults written out, and an override that changes only its field. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeInvitee, makeInviting, makeKeptInvitation } from '../inviting.ts';

test('the invitee is Omar Reed as a member, and his invitation into Acme is Dana’s, open until the second 2000', () => {
  const { email, ...shown } = makeKeptInvitation();
  assert.equal(email, 'omar@acme.example');
  assert.deepEqual(shown, {
    ...{ name: 'Omar Reed', role: 'member', workspace: { id: 'workspace-1', name: 'Acme' }, by: 'Dana' },
    ...{ expiresAt: 2000, isUsed: false, isWithdrawn: false, state: 'invited' },
  });
});

test('an override changes only its field', () => {
  assert.deepEqual(
    [makeInvitee({ role: 'finance' }), makeKeptInvitation({ isUsed: true })],
    [
      { ...makeInvitee(), role: 'finance' },
      { ...makeKeptInvitation(), isUsed: true },
    ],
  );
});

test('the copy that invites is Acme, owned by Dana, with nobody invited', async () => {
  const { memory, store } = await makeInviting();
  assert.deepEqual(
    [memory.copy.held()?.name, memory.copy.held()?.settings.owner, store.held],
    ['Acme', 'dana@acme.example', []],
  );
});
