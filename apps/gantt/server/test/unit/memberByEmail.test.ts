// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person signed in found in the team by their email: any case, and nobody for an empty or unknown address or a
 * member without one.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { memberByEmail } from '../../src/domain/team.ts';
import { makeEmail, makeMember } from '../factories.ts';

/** Dana with her work account, Omar without one. */
const TEAM = {
  timezone: 'Europe/Kyiv',
  members: [makeMember({ email: makeEmail() }), makeMember({ id: 'dev-2', name: 'Omar' })],
};

test.each([
  [makeEmail(), 'dev-1'],
  [makeEmail('Dana').toUpperCase(), 'dev-1'],
  [makeEmail('omar'), null],
  ['', null],
])('the email %s is the member %s', (email, member) => {
  assert.equal(memberByEmail(TEAM, email), member);
});
