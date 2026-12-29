// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's roles over HTTP: a change posted, the role after it read, and each refusal back as what it is. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NoAccessError } from '../../src/application/noAccess.ts';
import { RoleChangedError, RoleRefusedError, type RoleAsked } from '../../src/application/roles.ts';
import { httpRoles } from '../../src/infrastructure/httpRoles.ts';
import { fakeServer } from '../fixtures.ts';
import { makeRole } from '../teamRoles.ts';

/** «Site lead» removed, its people given the ready Member. */
function makeAsked(): RoleAsked {
  const [role, said] = [makeRole(), { comment: '', summary: 'Site lead removed' }];
  return { role, change: { action: 'role.remove', seen: role, to: 'member', ...said } };
}

/** What the change ends with when the server answers this: the role, or why it was refused. */
function answerTo(status: number, body: unknown): Promise<unknown> {
  return httpRoles(fakeServer(status, body).fetchFn)
    .change(makeAsked())
    .catch((error: unknown) => error);
}

void test('the change is posted as it is asked, and the role after it comes back, a client’s one told so', async () => {
  const server = fakeServer(200, { role: { ...makeRole(), client: true, later: 'x' } });
  assert.deepEqual(await httpRoles(server.fetchFn).change(makeAsked()), makeRole({ client: true }));
  assert.deepEqual(server.calls, [`POST /api/workspace/roles ${JSON.stringify(makeAsked())}`]);
  const bare = { id: 'member', can: {} };
  assert.deepEqual(await answerTo(200, { role: bare }), bare);
});

void test('AC5: a refusal carries the server’s sentence, its kind and the field at fault', async () => {
  const taken = await answerTo(422, { error: 'There is one', field: 'name', kind: 'name-taken' });
  const over = await answerTo(403, { error: 'Not yours to give', kind: 'right', of: [] });
  assert.ok(taken instanceof RoleRefusedError && over instanceof RoleRefusedError);
  assert.deepEqual([taken.message, taken.refusal], ['There is one', { kind: 'name-taken', field: 'name' }]);
  assert.deepEqual([over.message, over.refusal], ['Not yours to give', { kind: 'right', field: null }]);
});

void test('a role changed meanwhile is a conflict with the one there is, or with none when it is gone', async () => {
  const [now, gone] = [
    await answerTo(409, { error: 'It changed', kind: 'changed', now: makeRole({ name: 'Lead' }) }),
    await answerTo(409, { error: 'It is gone', kind: 'changed', now: null }),
  ];
  assert.ok(now instanceof RoleChangedError && gone instanceof RoleChangedError);
  assert.deepEqual([now.conflict, now.message, now.now], [true, 'It changed', makeRole({ name: 'Lead' })]);
  assert.deepEqual([gone.conflict, gone.now], [true, null]);
});

void test('one who may do nothing with the roles is told so, and any other failure says its reason', async () => {
  assert.deepEqual(await answerTo(403, { error: 'Not yours' }), new NoAccessError('Not yours'));
  const failed = [await answerTo(503, {}), await answerTo(500, { role: makeRole() })];
  assert.deepEqual(failed.map(String), ['Error: HTTP 503', 'Error: HTTP 500']);
});

void test('an answer whose role the page cannot read whole is no answer', async () => {
  const broken = [
    null,
    { ...makeRole(), id: 7 },
    { ...makeRole(), can: null },
    { ...makeRole(), can: { gossip: { do: ['see'], whose: 'all' } } },
    { ...makeRole(), can: { tasks: { do: ['sell'], whose: 'all' } } },
    { ...makeRole(), can: { tasks: { do: ['see'], whose: 'nobody' } } },
  ];
  const told = await Promise.all(broken.map(async (role) => String(await answerTo(200, { role }))));
  assert.deepEqual(told, Array<string>(6).fill('Error: HTTP 200'));
});
