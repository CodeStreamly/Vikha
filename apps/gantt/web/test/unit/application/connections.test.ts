// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections: the clients connected to the copy as GanttApp shows them, and a change GanttApp reports
 * turned into the server's calls (rights changed, a client disconnected).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientKind, ConnectionsKeeper, drawnAfter, openConnections } from '../../../src/application/connections.ts';
import type { Connection } from '../../../src/application/ports.ts';
import type { McpState } from '../../../../design-system/index.d.ts';
import { reporter } from '../../fixtures.ts';
import { fakeConnections, makeConnection } from '../../connecting.ts';

const URL = 'https://vikha.acme.example/mcp';

/** The server's clients after a keeper read `kept` and saved what `next` made of them, with the calls it made. */
async function savedAs(
  kept: Connection[],
  next: (clients: McpState['clients']) => McpState['clients'],
): Promise<{ store: ReturnType<typeof fakeConnections>; after: McpState }> {
  const store = fakeConnections(kept);
  const keeper = new ConnectionsKeeper(store, URL);
  const before = await keeper.read();
  return { store, after: await keeper.save({ ...before, clients: next(before.clients) }) };
}

void test('the clients are shown with the address, the name the client gave as its account, and its times', async () => {
  const store = fakeConnections([makeConnection({ lastUsedAt: '2026-12-04T10:00:00.000Z', rights: 'propose' })]);
  assert.deepEqual(await new ConnectionsKeeper(store, URL).read(), {
    url: 'https://vikha.acme.example/mcp',
    clients: [
      {
        id: 'grant-1',
        client: 'code',
        account: 'Acme Agent',
        at: '2026-12-03T09:00:00.000Z',
        last: '2026-12-04T10:00:00.000Z',
        rights: 'propose',
      },
    ],
  });
});

void test('the kind of client is read from the name it gave: ChatGPT, Claude, else an agent in code', () => {
  assert.deepEqual(
    ['ChatGPT', 'OpenAI connector', 'Claude', 'claude.ai', 'Claude Code (vikha)', 'Cursor', ''].map(clientKind),
    ['chatgpt', 'chatgpt', 'claude', 'claude', 'code', 'code', 'code'],
  );
});

void test('a client whose rights changed is given them, and the state after is what the server kept', async () => {
  const { store, after } = await savedAs(
    [makeConnection(), makeConnection({ id: 'grant-2', name: 'Lumen Bot' })],
    (clients) => clients.map((c) => (c.id === 'grant-2' ? { ...c, rights: 'propose' as const } : c)),
  );
  assert.deepEqual(store.calls, ['list', 'change grant-2 propose']);
  assert.deepEqual(
    after.clients.map((c) => [c.id, c.rights]),
    [
      ['grant-1', 'read'],
      ['grant-2', 'propose'],
    ],
  );
});

void test('a client missing from the next state is disconnected, and gone from the state after', async () => {
  const { store, after } = await savedAs([makeConnection(), makeConnection({ id: 'grant-2' })], (clients) =>
    clients.filter((c) => c.id !== 'grant-1'),
  );
  assert.deepEqual(store.calls, ['list', 'revoke grant-1']);
  assert.deepEqual(
    after.clients.map((c) => c.id),
    ['grant-2'],
  );
});

void test('a state with nothing changed calls nothing, and a second save starts from what the first one kept', async () => {
  const store = fakeConnections([makeConnection()]);
  const keeper = new ConnectionsKeeper(store, URL);
  const before = await keeper.read();
  await keeper.save(before);
  const [first, second] = [keeper.save({ ...before, clients: [] }), keeper.save({ ...before, clients: [] })];
  await Promise.all([first, second]);
  assert.deepEqual(store.calls, ['list', 'revoke grant-1']);
});

void test('a refused change rejects, so GanttApp keeps showing the clients as they were, and the next save tries it again', async () => {
  const store = fakeConnections([makeConnection()], new Error('no connected client grant-1'), 'changes');
  const keeper = new ConnectionsKeeper(store, URL);
  await keeper.read();
  await assert.rejects(keeper.save({ url: URL, clients: [] }), /no connected client grant-1/u);
  await assert.rejects(keeper.save({ url: URL, clients: [] }), /no connected client grant-1/u);
  assert.deepEqual(store.calls, ['list', 'revoke grant-1', 'revoke grant-1']);
});

void test('a list the server cannot give is reported and opens as none, so Settings shows no Connections part', async () => {
  const seen = reporter();
  const keeper = new ConnectionsKeeper(fakeConnections([], new Error('HTTP 502')), URL);
  assert.equal(await openConnections(keeper, seen), null);
  assert.deepEqual(seen.reports, [['HTTP 502', { action: 'read the connected clients' }]]);
});

void test('the page is drawn only once the clients are in, each state in the order it came', async () => {
  const drawn: string[] = [];
  let open = (): void => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  const draw = drawnAfter(opened, (state: string) => {
    drawn.push(state);
  });
  draw('loading');
  draw('ready');
  const early = [...drawn];
  open();
  await opened;
  await Promise.resolve();
  assert.deepEqual([early, drawn], [[], ['loading', 'ready']]);
});
