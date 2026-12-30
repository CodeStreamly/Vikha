// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The two sides of a change to a member's access: one who comes, or leaves, is measured from somebody with no role. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { judgedOf } from '../src/accessChange.ts';
import { workspaceMember } from '../src/memberRoles.ts';
import { makeRoleMember, makeRoleSpace } from './roleSpaces.ts';

test('one who comes and one who leaves are both judged from a person in the workspace with no role', () => {
  const owner = workspaceMember({ email: 'dana', person: 'dana', role: 'owner' });
  const omar = workspaceMember({ email: 'omar', person: 'omar', role: 'observer' });
  const changes = [
    { was: null, now: omar },
    { was: omar, now: { ...omar, state: 'left' as const } },
  ];
  const judged = changes.map((change) => judgedOf(makeRoleSpace(), owner, change));
  const nobody = makeRoleMember({ email: '', person: null });
  assert.deepEqual(
    judged.map(({ before, after, isTurn, isLeaving }) => [before, after.role, isTurn, isLeaving]),
    [
      [nobody, 'observer', true, false],
      [nobody, 'observer', true, true],
    ],
  );
});
