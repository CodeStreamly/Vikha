// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's members over HTTP: the requests that list them and set one's access, and how the answers come back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceMember } from '@vikha/domain';
import { httpMembers } from '../../src/infrastructure/httpMembers.ts';
import { fakeServer } from '../fixtures.ts';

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
  assert.deepEqual(answers, [[makeServerMember()], [makeServerMember()]]);
});

void test('one off the team, a field the page does not read left out; a member it cannot read refuses the answer', async () => {
  const off = makeServerMember({ person: null, access: {}, state: 'invited' });
  assert.deepEqual(await httpMembers(fakeServer(200, { members: [{ ...off, joined: 'x' }] }).fetchFn).list(), [off]);
  const broken = [
    [{ ...makeServerMember(), role: 'admin' }],
    [{ ...makeServerMember(), state: 'gone' }],
    [{ ...makeServerMember(), access: { areas: { money: 'all' } } }],
    [{ ...makeServerMember(), access: { projects: 'some' } }],
    [{ ...makeServerMember(), access: { projects: ['site', 7] } }],
    [{ ...makeServerMember(), access: null }],
    [{ ...makeServerMember(), access: 'everything' }],
    [{ ...makeServerMember(), email: 7 }],
    'none',
  ];
  const refusals = await Promise.all(
    broken.map((members) =>
      httpMembers(fakeServer(200, { members }).fetchFn)
        .list()
        .then(
          () => 'read',
          (error: unknown) => (error instanceof Error ? error.message : 'odd'),
        ),
    ),
  );
  assert.deepEqual(refusals, Array<string>(9).fill('HTTP 200'));
});

void test("the server's refusal is the rejection", async () => {
  const s = fakeServer(403, { error: 'You may not edit the people of this workspace' });
  await assert.rejects(httpMembers(s.fetchFn).save(makeServerMember(), ''), /You may not edit the people/u);
});

void test('a member who sees every project is read as seeing all of them', async () => {
  const everywhere = makeServerMember({ access: { projects: 'all' } });
  assert.deepEqual(await httpMembers(fakeServer(200, { members: [everywhere] }).fetchFn).list(), [
    makeServerMember({ access: { projects: 'all' } }),
  ]);
});
