// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the factories of roles build by default, so that the rules' tests may leave it unsaid. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { sameUnderTwoSeeds } from './invented.ts';
import { makeNamedMember, makeOwner, makeRole, makeRoleMember, makeRoleSpace } from './roleSpaces.ts';

test('a role is the workspace’s own and opens nothing', () => {
  assert.deepEqual(makeRole(), { id: 'R-1', name: 'Analyst', can: {} });
});

test('a workspace has three projects, one team and no role changed', () => {
  const { roles, projects, teams, people } = makeRoleSpace();
  assert.deepEqual(
    projects.map(({ id, people: crew }) => [id, ...crew]),
    [['site', 'dana', 'omar'], ['app', 'nadia'], ['crm']],
  );
  assert.deepEqual([roles, teams], [[], [{ lead: 'dana', members: ['dana', 'lee'] }]]);
  assert.deepEqual(people, ['dana', 'nadia', 'omar', 'lee']);
});

test('a member is in the workspace with nothing given, whichever way they are kept, and only their email is drawn', () => {
  const seat = { person: 'dana', role: 'member', state: 'active' };
  assert.deepEqual(sameUnderTwoSeeds(makeRoleMember), { ...seat, roles: [], except: [] });
  assert.deepEqual(sameUnderTwoSeeds(makeNamedMember), { ...seat, access: {} });
  assert.deepEqual(sameUnderTwoSeeds(makeOwner), { ...seat, person: 'olga', role: 'owner', roles: [], except: [] });
});
