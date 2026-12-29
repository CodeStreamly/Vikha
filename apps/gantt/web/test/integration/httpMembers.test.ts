// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's members over HTTP: the requests that list them and set one's access, and how the answers come back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceMember } from '@vikha/domain';
import { httpMembers } from '../../src/infrastructure/httpMembers.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer } from '../fixtures.ts';
import { makeGiven, makeRole, makeTeamMember } from '../teamRoles.ts';

/** Dana as the server sends her: on the team as `dev-1`, finance seeing only the site. */
function makeServerMember(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  const access = { areas: { money: 'view' as const }, projects: ['site'] };
  return { email: 'dana@acme.example', person: 'dev-1', role: 'finance', access, state: 'active', ...over };
}

void test('list is GET /api/members; save is PUT with the member and why; each answers the members', async () => {
  const s = fakeServer(200, { members: [makeServerMember()] });
  const store = httpMembers(s.fetchFn);
  const answers = [await store.list(), await store.save(makeServerMember(), 'books the invoices')];
  assert.deepEqual(s.calls, [
    'GET /api/members',
    `PUT /api/members ${JSON.stringify({ member: makeServerMember(), note: 'books the invoices' })}`,
  ]);
  assert.deepEqual(answers, [{ members: [makeServerMember()] }, { members: [makeServerMember()] }]);
});

void test('one off the team, a field the page does not read left out; a member it cannot read refuses the answer', async () => {
  const off = makeServerMember({ person: null, access: {}, state: 'invited' });
  assert.deepEqual(await httpMembers(fakeServer(200, { members: [{ ...off, joined: 'x' }] }).fetchFn).list(), {
    members: [off],
  });
  const broken = [
    [{ ...makeServerMember(), role: 7 }],
    [{ ...makeServerMember(), access: { except: [{ projects: 'all' }] } }],
    [{ ...makeServerMember(), state: 'gone' }],
    [{ ...makeServerMember(), access: { areas: { money: 'all' } } }],
    [{ ...makeServerMember(), access: { projects: 'some' } }],
    [{ ...makeServerMember(), access: { projects: ['site', 7] } }],
    [{ ...makeServerMember(), access: null }],
    [{ ...makeServerMember(), access: 'everything' }],
    [{ ...makeServerMember(), email: 7 }],
    'none',
  ];
  const refusals = await outcomesOf(broken, (members) => httpMembers(fakeServer(200, { members }).fetchFn).list());
  assert.deepEqual(refusals, Array<string>(10).fill('HTTP 200'));
});

void test("the server's refusal is the rejection", async () => {
  const s = fakeServer(403, { error: 'You may not edit the people of this workspace' });
  await assert.rejects(httpMembers(s.fetchFn).save(makeServerMember(), ''), /You may not edit the people/u);
});

void test('a member who sees every project is read as seeing all of them', async () => {
  const everywhere = makeServerMember({ access: { projects: 'all' } });
  assert.deepEqual(await httpMembers(fakeServer(200, { members: [everywhere] }).fetchFn).list(), {
    members: [makeServerMember({ access: { projects: 'all' } })],
  });
});

void test('AC2: the roles are read with the members, each of whom is told with what they were given', async () => {
  const except = [{ projects: ['site'], can: { payments: { do: ['see' as const], whose: 'projects' as const } } }];
  const given = makeGiven({ word: 'member', roles: [{ role: 'site-lead', projects: ['site'] }], except });
  const dana = makeTeamMember({ role: 'site-lead', access: { projects: ['site'], except }, given });
  const { given: told, ...kept } = dana;
  const listed = { members: [{ ...kept, ...told }], roles: [makeRole()] };
  assert.deepEqual(await httpMembers(fakeServer(200, listed).fetchFn).list(), { members: [dana], roles: [makeRole()] });
  const gone = { ...kept, ...makeGiven({ roles: [], roleGone: true }) };
  const back = await httpMembers(fakeServer(200, { members: [gone], roles: [] }).fetchFn).list();
  assert.deepEqual(back.members[0]?.given, makeGiven({ roles: [], roleGone: true }));
});

void test('a member or a role told in a way the page cannot read refuses the answer', async () => {
  const given = { word: 'member', roles: [], except: [] };
  const members = [{ ...makeServerMember(), ...given }];
  const broken = [
    { members: [{ ...members[0], word: 'king' }] },
    { members: [{ ...members[0], roles: [{ role: 'member' }] }] },
    { members: [{ ...members[0], roles: [{ projects: 'all' }] }] },
    { members: [{ ...members[0], except: [{ projects: 'all' }] }] },
    { members: [{ ...members[0], except: [{ can: {} }] }] },
    { members, roles: [{ id: 'x' }] },
  ];
  const told = await outcomesOf(broken, (body) => httpMembers(fakeServer(200, body).fetchFn).list());
  assert.deepEqual(told, Array<string>(6).fill('HTTP 200'));
});
