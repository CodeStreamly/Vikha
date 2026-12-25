// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher over HTTP (#245): the list read from `GET /api/workspaces`, a switch through
 * `PUT /api/session`, an add through `POST /api/workspaces` and whether an address is free, each answer narrowed and any
 * other refused with the server's reason or its status.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceRow } from '../../src/application/workspaces.ts';
import { httpWorkspaces } from '../../src/infrastructure/httpWorkspaces.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer } from '../fixtures.ts';
import { makeIcon } from '../settingUp.ts';
import { makeAskedWorkspace, makeTwoWorkspaceRows, makeWorkspaceRow } from '../signingIn.ts';

/** The server's answer to a switch or an add: the workspace opened, by its id and name. */
const OPENED = { workspace: { id: 'ws-2', name: 'Lumen Works' } };

/** A row as the server sends it: no `url` where the workspace has no address. */
function sent({ url, ...row }: WorkspaceRow): object {
  return url === null ? row : { ...row, url };
}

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
  const rows = [
    ...makeTwoWorkspaceRows(),
    makeWorkspaceRow({ id: 'ws-3', url: 'https://lumen.vikha.local', logo: makeIcon() }),
  ];
  const s = server(200, { workspaces: rows.map(sent) });
  assert.deepEqual(await httpWorkspaces(s.fetchFn).list(), rows);
  assert.deepEqual(s.calls, ['GET /api/workspaces']);
});

void test('AC3: a workspace whose sign-in ran out is read with no role, marked as ran out', async () => {
  const row = makeWorkspaceRow({ role: null, current: false, expired: true });
  assert.deepEqual(await httpWorkspaces(server(200, { workspaces: [sent(row)] }).fetchFn).list(), [row]);
});

void test('#388 AC1: a row says whose it is, how many are in it and when they last came in, each null when not known', async () => {
  const unknown = makeWorkspaceRow({ id: 'ws-2', person: null, members: null, lastIn: null });
  const s = server(200, {
    workspaces: [sent(makeWorkspaceRow({ person: 'Dana', members: 4, lastIn: '2026-12-05' })), sent(unknown)],
  });
  const rows = await httpWorkspaces(s.fetchFn).list();
  assert.deepEqual(
    rows.map(({ person, members, lastIn }) => [person, members, lastIn]),
    [
      ['Dana', 4, '2026-12-05'],
      [null, null, null],
    ],
  );
});

void test('#464: the open one’s row says whether it is the copy’s last, another says nothing, any other shape is refused', async () => {
  const [acme, lumen] = makeTwoWorkspaceRows();
  const answers = [[{ ...acme, last: true }], [{ ...acme, last: false }, lumen]];
  const read: unknown[] = [];
  for (const rows of answers) {
    const body = { workspaces: rows.flatMap((row) => (row === undefined ? [] : [sent(makeWorkspaceRow(row))])) };
    read.push((await httpWorkspaces(server(200, body).fetchFn).list()).map((row) => row.last));
  }
  const wrong = { workspaces: [{ ...sent(makeWorkspaceRow()), last: 'yes' }] };
  assert.deepEqual(read, [[true], [false, undefined]]);
  await assert.rejects(httpWorkspaces(server(200, wrong).fetchFn).list(), /^Error: HTTP 200$/u);
});

void test('#388: a list whose row says whose it is, its members or its last day in another shape is refused whole', async () => {
  const wrong = [
    { person: 7 },
    { members: '4' },
    { members: undefined },
    { lastIn: 5 },
    { lastIn: 'yesterday' },
    { lastIn: '2026-12-05T10:00:00Z' },
    { lastIn: 'on 2026-12-05' },
  ];
  const outcomes = await outcomesOf(wrong, (over) =>
    httpWorkspaces(server(200, { workspaces: [{ ...sent(makeWorkspaceRow()), ...over }] }).fetchFn).list(),
  );
  assert.deepEqual(outcomes, Array<string>(7).fill('HTTP 200'));
});

void test('a list with a row the page cannot read, or no list at all, is refused whole', async () => {
  const answers: [number, unknown][] = [
    [200, { workspaces: [{ ...sent(makeWorkspaceRow()), role: 'guest' }] }],
    [200, { workspaces: [{ ...sent(makeWorkspaceRow()), current: 'yes' }] }],
    [200, { workspaces: [{ ...sent(makeWorkspaceRow()), expired: 1 }] }],
    [200, { workspaces: [{ ...sent(makeWorkspaceRow()), email: 7 }] }],
    [200, { workspaces: [{ ...sent(makeWorkspaceRow()), name: null }] }],
    [200, { workspaces: [{ ...sent(makeWorkspaceRow()), url: 'http://acme.vikha.local' }] }],
    [200, { rows: [] }],
    [500, { error: 'boom' }],
  ];
  const outcomes = await outcomesOf(answers, ([status, body]) => httpWorkspaces(server(status, body).fetchFn).list());
  assert.deepEqual(outcomes, [...Array<string>(7).fill('HTTP 200'), 'boom']);
});

void test('AC2: a switch is PUT /api/session naming the workspace, done when the server says it opened it', async () => {
  const s = server(200, OPENED);
  assert.equal(await httpWorkspaces(s.fetchFn).open('ws-2'), null);
  assert.deepEqual(s.calls, ['PUT /api/session {"workspace":"ws-2"}']);
});

void test('#386 AC5: an add is POST /api/workspaces with the name, the address, the start and how its maker is seen, done when the server made and opened it', async () => {
  const s = server(201, OPENED);
  await httpWorkspaces(s.fetchFn).add(
    makeAskedWorkspace({ start: 'example', person: { name: 'Dana', picture: 'account' } }),
  );
  assert.deepEqual(s.calls, [
    'POST /api/workspaces {"name":"Lumen Works","address":"lumen-works","start":"example","person":{"name":"Dana","picture":"account"}}',
  ]);
});

void test('#386 AC2: an add at an address taken meanwhile rejects naming the field, with the reason or the status', async () => {
  const [said, silent] = [server(409, { error: 'Choose another', field: 'address' }), server(409, {})];
  await assert.rejects(httpWorkspaces(said.fetchFn).add(makeAskedWorkspace()), {
    name: 'AddressTakenError',
    message: 'Choose another',
    field: 'address',
  });
  await assert.rejects(httpWorkspaces(silent.fetchFn).add(makeAskedWorkspace()), { message: 'HTTP 409' });
});

void test('#386 AC2: whether an address is free is GET /api/workspaces/address, the address written as a query', async () => {
  const [free, taken] = [server(200, { ok: true }), server(200, { ok: false })];
  const said = [
    await httpWorkspaces(free.fetchFn).isFree('lumen-works'),
    await httpWorkspaces(taken.fetchFn).isFree('a&b'),
  ];
  assert.deepEqual(
    [said, free.calls, taken.calls],
    [[true, false], ['GET /api/workspaces/address?address=lumen-works'], ['GET /api/workspaces/address?address=a%26b']],
  );
});

void test('#386 AC2: an answer that does not say whether the address is free, or a refusal, rejects with why', async () => {
  const answers = [server(200, { ok: 'yes' }), server(401, { error: 'Enter first' })];
  const outcomes = await outcomesOf(answers, (s) => httpWorkspaces(s.fetchFn).isFree('acme'));
  assert.deepEqual(outcomes, ['HTTP 200', 'Enter first']);
});

void test('#385 AC2: the address the opened workspace has is read, and one that is no https address refuses the answer', async () => {
  const url = 'https://lumen.vikha.local';
  const opened = [
    await httpWorkspaces(server(200, { ...OPENED, url }).fetchFn).open('ws-2'),
    await httpWorkspaces(server(201, { ...OPENED, url }).fetchFn).add(makeAskedWorkspace()),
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
      httpWorkspaces(s.fetchFn).add(makeAskedWorkspace()),
    ),
  ]);
  assert.deepEqual(refusals, [
    ['No sign-in of this browser belongs to that workspace', 'HTTP 200'],
    ['Enter first', 'HTTP 201'],
  ]);
});
