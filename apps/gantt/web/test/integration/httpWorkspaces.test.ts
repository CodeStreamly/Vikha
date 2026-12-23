// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher over HTTP (#245): the list read from `GET /api/workspaces`, a switch through
 * `PUT /api/session` and an add through `POST /api/workspaces`, each answer narrowed and any other refused with the
 * server's reason or its status.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpWorkspaces } from '../../src/infrastructure/httpWorkspaces.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer } from '../fixtures.ts';
import { makeTwoWorkspaceRows, makeWorkspaceRow } from '../signingIn.ts';

/** The server's answer to a switch or an add: the workspace opened, by its id and name. */
const OPENED = { workspace: { id: 'ws-2', name: 'Lumen Works' } };

/** A fake server that answers with this status and body as fetch does, `ok` for every 2xx, and keeps each request. */
function server(status: number, body: unknown) {
  const s = fakeServer(status, body);
  const fetchFn: typeof s.fetchFn = async (input, init) => ({
    ...(await s.fetchFn(input, init)),
    ok: status >= 200 && status < 300,
  });
  return { calls: s.calls, fetchFn };
}

void test('AC1: the list is GET /api/workspaces, each row with its name, sign-in, role and which one is open', async () => {
  const rows = makeTwoWorkspaceRows();
  const s = server(200, { workspaces: rows });
  assert.deepEqual(await httpWorkspaces(s.fetchFn).list(), rows);
  assert.deepEqual(s.calls, ['GET /api/workspaces']);
});

void test('AC3: a workspace whose sign-in ran out is read with no role, marked as ran out', async () => {
  const row = makeWorkspaceRow({ role: null, current: false, expired: true });
  assert.deepEqual(await httpWorkspaces(server(200, { workspaces: [row] }).fetchFn).list(), [row]);
});

void test('a list with a row the page cannot read, or no list at all, is refused whole', async () => {
  const answers: [number, unknown][] = [
    [200, { workspaces: [{ ...makeWorkspaceRow(), role: 'guest' }] }],
    [200, { workspaces: [{ ...makeWorkspaceRow(), current: 'yes' }] }],
    [200, { workspaces: [{ ...makeWorkspaceRow(), expired: 1 }] }],
    [200, { workspaces: [{ ...makeWorkspaceRow(), email: 7 }] }],
    [200, { workspaces: [{ ...makeWorkspaceRow(), name: null }] }],
    [200, { rows: [] }],
    [500, { error: 'boom' }],
  ];
  const outcomes = await outcomesOf(answers, ([status, body]) => httpWorkspaces(server(status, body).fetchFn).list());
  assert.deepEqual(outcomes, ['HTTP 200', 'HTTP 200', 'HTTP 200', 'HTTP 200', 'HTTP 200', 'HTTP 200', 'boom']);
});

void test('AC2: a switch is PUT /api/session naming the workspace, done when the server says it opened it', async () => {
  const s = server(200, OPENED);
  assert.equal(await httpWorkspaces(s.fetchFn).open('ws-2'), null);
  assert.deepEqual(s.calls, ['PUT /api/session {"workspace":"ws-2"}']);
});

void test('AC4: an add is POST /api/workspaces with the name, done when the server made and opened it', async () => {
  const s = server(201, OPENED);
  await httpWorkspaces(s.fetchFn).add('New workspace');
  assert.deepEqual(s.calls, ['POST /api/workspaces {"name":"New workspace"}']);
});

void test('#385 AC2: the address the opened workspace has is read, and one that is no https address refuses the answer', async () => {
  const url = 'https://lumen.vikha.local';
  const opened = [
    await httpWorkspaces(server(200, { ...OPENED, url }).fetchFn).open('ws-2'),
    await httpWorkspaces(server(201, { ...OPENED, url }).fetchFn).add('Lumen Works'),
  ];
  const wrong = [7, null, 'javascript:0', 'http://lumen.vikha.local'];
  const outcomes = await outcomesOf(wrong, (said) =>
    httpWorkspaces(server(200, { ...OPENED, url: said }).fetchFn).open('ws-2'),
  );
  assert.deepEqual([opened, outcomes], [[url, url], wrong.map(() => 'HTTP 200')]);
});

void test('a switch or an add the server refuses, or answers without the workspace, rejects with why', async () => {
  const refusals = await Promise.all([
    outcomesOf(
      [
        server(403, { error: 'No sign-in of this browser belongs to that workspace' }),
        server(200, { workspace: { id: 'ws-2' } }),
      ],
      (s) => httpWorkspaces(s.fetchFn).open('ws-2'),
    ),
    outcomesOf([server(401, { error: 'Enter first' }), server(201, {})], (s) =>
      httpWorkspaces(s.fetchFn).add('New workspace'),
    ),
  ]);
  assert.deepEqual(refusals, [
    ['No sign-in of this browser belongs to that workspace', 'HTTP 200'],
    ['Enter first', 'HTTP 201'],
  ]);
});
