// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The session answers the sign-in tests expect, written out once, fresh on every call. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeOwnerSession, makePersonNamed } from '../signingIn.ts';

test("the owner's session is Dana (dev-1) as the owner, Google and the name offered, the copy not empty, fresh on every call", () => {
  assert.deepEqual(
    [makeOwnerSession(), makeOwnerSession() === makeOwnerSession()],
    [
      [
        200,
        {
          person: { name: 'Dana', email: 'dana@acme.example', picture: null, member: 'dev-1', role: 'owner' },
          ways: ['google', 'name'],
          empty: false,
        },
      ],
      false,
    ],
  );
});

test('the person named is Dana (dev-1), the owner, with no photo; an override changes only its field; fresh on every call', () => {
  assert.deepEqual(
    [makePersonNamed(), makePersonNamed({ role: 'member' })['role'], makePersonNamed() === makePersonNamed()],
    [{ name: 'Dana', email: 'dana@acme.example', picture: null, member: 'dev-1', role: 'owner' }, 'member', false],
  );
});
