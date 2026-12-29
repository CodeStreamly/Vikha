// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invented roles and members, pinned: their fixed defaults, fresh objects, and one field changed at a time. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shownAs } from '../../src/application/members.ts';
import { makeEmail } from '../fixtures.ts';
import { fakeTeam, makeGiven, makeOwner, makeRole, makeTeamMember } from '../teamRoles.ts';

void test('the role, what was given and the members are as they are written, and fresh at each call', () => {
  const { id, from, name, can } = makeRole();
  assert.deepEqual([id, from, name], ['site-lead', 'member', 'Site lead']);
  assert.deepEqual(can, { tasks: { do: ['see', 'change'], whose: 'projects' } });
  assert.deepEqual(makeGiven(), { word: 'member', roles: [{ role: 'member', projects: 'all' }], except: [] });
  const [dana, nadia] = [makeTeamMember(), makeOwner()];
  assert.deepEqual([dana.email, dana.person, dana.role, dana.access], [makeEmail('dana'), 'dev-1', 'member', {}]);
  assert.deepEqual(
    [nadia.email, nadia.person, nadia.role, nadia.given?.roles],
    [makeEmail('nadia'), 'pm-1', 'owner', []],
  );
  assert.notEqual(makeRole().can, can);
  assert.deepEqual(makeRole({ name: 'Lead' }), { ...makeRole(), name: 'Lead' });
  assert.deepEqual(makeTeamMember({ state: 'left' }), { ...makeTeamMember(), state: 'left' });
});

void test('the page shows each of them by the word they were given', () => {
  const words = [makeOwner(), makeTeamMember()].map(
    (one) => shownAs({ email: one.email, member: one.person }, one).role,
  );
  assert.deepEqual(words, ['owner', 'member']);
});

void test('the server in memory keeps the owner and Dana, and no role', async () => {
  assert.deepEqual(await fakeTeam().members.list(), { members: [makeOwner(), makeTeamMember()], roles: [] });
});
