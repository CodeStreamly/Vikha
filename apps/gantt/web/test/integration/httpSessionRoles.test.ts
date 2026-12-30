// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The roles in `GET /api/session`: those the person signed in was given, and the workspace's as far as they are told. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpSession } from '../../src/infrastructure/httpSession.ts';
import { fakeServer } from '../fixtures.ts';
import { makeSignedInPerson } from '../signingIn.ts';
import { makeGiven, makeRole } from '../teamRoles.ts';

void test('the person is read with the roles they were given and those of the workspace; with none when one is no role', async () => {
  const given = makeGiven({ roles: [{ role: 'site-lead', projects: ['site'] }] });
  const rights = { role: 'site-lead', access: { projects: ['site'] }, state: 'active' as const };
  const told = { ...makeSignedInPerson({ role: 'member' }), rights: { ...rights, ...given }, roles: [makeRole()] };
  const read = await httpSession(fakeServer(200, { person: told, ways: ['google'] }).fetchFn).read();
  assert.deepEqual(read.person, { ...told, rights: { ...rights, given } });
  const broken = { person: { ...told, roles: [{ id: 'site-lead' }] }, ways: ['google'] };
  const { person } = await httpSession(fakeServer(200, broken).fetchFn).read();
  assert.deepEqual([person?.name, person?.roles], [told.name, undefined]);
});
