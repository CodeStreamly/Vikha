// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The connected AI clients over HTTP: the requests that list, change and disconnect them, and how the server's
 * answers come back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpConnections } from '../../src/infrastructure/httpConnections.ts';
import { fakeServer } from '../fixtures.ts';
import { makeConnection } from '../connecting.ts';

void test('list is GET /api/connections; change is PUT with the rights; revoke is DELETE; each answers the clients', async () => {
  const s = fakeServer(200, { clients: [makeConnection({ id: 'grant-7', rights: 'propose' })] });
  const store = httpConnections(s.fetchFn);
  const answers = [await store.list(), await store.change('grant-7', 'propose'), await store.revoke('grant-7')];
  assert.deepEqual(s.calls, [
    'GET /api/connections',
    'PUT /api/connections/grant-7 {"rights":"propose"}',
    'DELETE /api/connections/grant-7',
  ]);
  assert.deepEqual(
    answers.map((clients) => clients.map((c) => [c.id, c.rights])),
    [[['grant-7', 'propose']], [['grant-7', 'propose']], [['grant-7', 'propose']]],
  );
});

void test("a grant's id goes into the path escaped", async () => {
  const s = fakeServer(200, { clients: [] });
  await httpConnections(s.fetchFn).revoke('a/b');
  assert.deepEqual(s.calls, ['DELETE /api/connections/a%2Fb']);
});

void test('a client used once keeps its last use, a field the page does not read is left out, and a client it cannot read refuses the whole answer', async () => {
  const used = makeConnection({ lastUsedAt: '2026-12-04T10:00:00.000Z' });
  assert.deepEqual(
    await httpConnections(fakeServer(200, { clients: [{ ...used, client: 'client-1' }] }).fetchFn).list(),
    [used],
  );
  const broken = [{ ...makeConnection(), rights: 'admin' }];
  await assert.rejects(httpConnections(fakeServer(200, { clients: broken }).fetchFn).list(), /HTTP 200/u);
  await assert.rejects(httpConnections(fakeServer(200, { clients: [{ id: 'grant-1' }] }).fetchFn).list(), /HTTP 200/u);
  await assert.rejects(httpConnections(fakeServer(200, { clients: 'none' }).fetchFn).list(), /HTTP 200/u);
});

void test("the server's refusal is the rejection", async () => {
  const s = fakeServer(404, { error: 'no connected client grant-9' });
  await assert.rejects(httpConnections(s.fetchFn).change('grant-9', 'read'), /no connected client grant-9/u);
});
