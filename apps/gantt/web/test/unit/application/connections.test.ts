// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections: the clients connected to the copy as GanttApp shows them, and a change GanttApp reports
 * turned into the server's calls (rights changed, a client disconnected).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConnectionsKeeper, drawnAfter, openConnections } from '../../../src/application/connections.ts';
import { NoAccessError } from '../../../src/application/noAccess.ts';
import type { Connection } from '../../../src/application/ports.ts';
import type { McpState } from '../../../../design-system/index.d.ts';
import { reporter } from '../../fixtures.ts';
import { fakeConnections, makeConnection } from '../../connecting.ts';

/** Where the page is, a copy whose workspaces have no addresses, and where agents connect to it. */
const [ORIGIN, URL] = ['https://vikha.acme.example', 'https://vikha.acme.example/mcp'];

/** The server's clients after a keeper read `kept` and saved what `next` made of them, with the calls it made. */
async function savedAs(
  kept: Connection[],
  next: (clients: McpState['clients']) => McpState['clients'],
): Promise<{ store: ReturnType<typeof fakeConnections>; after: McpState }> {
  const store = fakeConnections(kept);
  const keeper = new ConnectionsKeeper(store, ORIGIN);
  const before = await keeper.read();
  return { store, after: await keeper.save({ ...before, clients: next(before.clients) }) };
}

void test('the clients are shown with the address, who allowed them as their account, their times and rights', async () => {
  const used = makeConnection({ lastUsedAt: '2026-12-04T10:00:00.000Z', rights: 'propose', allowedBy: 'Dana' });
  assert.deepEqual(await new ConnectionsKeeper(fakeConnections([used]), ORIGIN).read(), {
    url: 'https://vikha.acme.example/mcp',
    clients: [
      {
        id: 'grant-1',
        client: 'other',
        name: 'Acme Agent',
        account: 'Dana',
        at: '2026-12-03T09:00:00.000Z',
        last: '2026-12-04T10:00:00.000Z',
        rights: 'propose',
      },
    ],
  });
});

void test('#709: agents connect at the copy’s own address, shown at a workspace’s before a change and after it', async () => {
  const [store, home] = [fakeConnections([makeConnection()]), 'https://vikha.local'];
  const answering = {
    ...store,
    list: async () => ({ ...(await store.list()), home }),
    change: async (id: string, rights: 'read' | 'propose') => ({ ...(await store.change(id, rights)), home }),
    revoke: async (id: string) => ({ ...(await store.revoke(id)), home }),
  };
  const keeper = new ConnectionsKeeper(answering, 'https://acme.vikha.local');
  const before = await keeper.read();
  const after = await keeper.save({ ...before, clients: before.clients.map((c) => ({ ...c, rights: 'propose' })) });
  assert.deepEqual([before.url, after.url], ['https://vikha.local/mcp', 'https://vikha.local/mcp']);
});

void test('#709: where the server names no other address agents connect at the one the page is at, its port kept', async () => {
  const shown: string[] = [];
  for (const origin of ['http://127.0.0.1:63200', 'https://vikha.acme.example:8443', 'https://vikha.local']) {
    shown.push((await new ConnectionsKeeper(fakeConnections([]), origin).read()).url);
  }
  assert.deepEqual(shown, [
    'http://127.0.0.1:63200/mcp',
    'https://vikha.acme.example:8443/mcp',
    'https://vikha.local/mcp',
  ]);
});

void test('AC1: every client goes by the name it registered with, none vouched for as a known one, nor by whom when the server names nobody', async () => {
  const names = ['Claude', 'ChatGPT', 'Claude Code (vikha)', 'Lumen Agent'];
  const store = fakeConnections(names.map((name, i) => makeConnection({ id: `grant-${String(i)}`, name })));
  const { clients } = await new ConnectionsKeeper(store, ORIGIN).read();
  assert.deepEqual(
    clients.map((c) => [c.client, c.name, c.account]),
    names.map((name) => ['other', name, '']),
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

void test('a client whose rights the next state does not say keeps them and stays connected', async () => {
  const { store, after } = await savedAs([makeConnection()], (clients) =>
    clients.map(({ rights: _rights, ...client }) => client),
  );
  assert.deepEqual([store.calls, after.clients.map((c) => c.rights)], [['list'], ['read']]);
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
  const keeper = new ConnectionsKeeper(store, ORIGIN);
  const before = await keeper.read();
  await keeper.save(before);
  const [first, second] = [keeper.save({ ...before, clients: [] }), keeper.save({ ...before, clients: [] })];
  await Promise.all([first, second]);
  assert.deepEqual(store.calls, ['list', 'revoke grant-1']);
});

void test('AC5: two rows changed one right after the other each keep their change, though each state shows only its own', async () => {
  const store = fakeConnections([makeConnection(), makeConnection({ id: 'grant-2' })]);
  const keeper = new ConnectionsKeeper(store, ORIGIN);
  const before = await keeper.read();
  const proposing = (id: string): McpState => ({
    ...before,
    clients: before.clients.map((c) => (c.id === id ? { ...c, rights: 'propose' as const } : c)),
  });
  const [, after] = await Promise.all([keeper.save(proposing('grant-1')), keeper.save(proposing('grant-2'))]);
  assert.deepEqual(
    [store.calls, after.clients.map((c) => c.rights)],
    [
      ['list', 'change grant-1 propose', 'change grant-2 propose'],
      ['propose', 'propose'],
    ],
  );
});

void test('AC5: a client let in while a change waits is not disconnected by it', async () => {
  const clients = [makeConnection()];
  const store = fakeConnections(clients);
  const keeper = new ConnectionsKeeper(
    { ...store, list: () => Promise.resolve({ clients: [...clients], home: null }) },
    ORIGIN,
  );
  const before = await keeper.read();
  clients.push(makeConnection({ id: 'grant-2' }));
  const read = keeper.read();
  await keeper.save({ ...before, clients: before.clients.map((c) => ({ ...c, rights: 'propose' })) });
  assert.deepEqual([(await read).clients.length, store.calls], [2, ['change grant-1 propose']]);
});

void test('AC4: a change of a client disconnected meanwhile is asked of the server, which says why it is refused', async () => {
  const store = fakeConnections([makeConnection()], new Error('This client is not connected any more'), 'changes');
  const keeper = new ConnectionsKeeper(store, ORIGIN);
  const before = await keeper.read();
  const next = { ...before, clients: before.clients.map((c) => ({ ...c, rights: 'propose' as const })) };
  store.list = () => Promise.resolve({ clients: [], home: null });
  const read = keeper.read();
  await assert.rejects(keeper.save(next), { message: 'This client is not connected any more' });
  assert.deepEqual((await read).clients, []);
});

void test('a refused change rejects, so GanttApp keeps showing the clients as they were, and the next save tries it again', async () => {
  const store = fakeConnections([makeConnection()], new Error('This client is not connected any more'), 'changes');
  const keeper = new ConnectionsKeeper(store, ORIGIN);
  await keeper.read();
  await assert.rejects(keeper.save({ url: URL, clients: [] }), { message: 'This client is not connected any more' });
  await assert.rejects(keeper.save({ url: URL, clients: [] }), { message: 'This client is not connected any more' });
  assert.deepEqual(store.calls, ['list', 'revoke grant-1', 'revoke grant-1']);
});

void test('a list the server cannot give is reported and opens as none, so Settings shows no Connections part', async () => {
  const seen = reporter();
  const keeper = new ConnectionsKeeper(fakeConnections([], new Error('HTTP 502')), ORIGIN);
  assert.equal(await openConnections(keeper, seen), null);
  assert.deepEqual(seen.reports, [['HTTP 502', { action: 'read the connected clients' }]]);
});

void test('a person who may not see the clients gets no Connections part, and nothing is reported', async () => {
  const seen = reporter();
  const refused = new NoAccessError('You may not edit the settings of this workspace');
  const keeper = new ConnectionsKeeper(fakeConnections([], refused), ORIGIN);
  assert.deepEqual([await openConnections(keeper, seen), seen.reports], [null, []]);
});

void test('the same change of rights asked twice at once is made once', async () => {
  const store = fakeConnections([makeConnection()]);
  const keeper = new ConnectionsKeeper(store, ORIGIN);
  const before = await keeper.read();
  const next = { ...before, clients: before.clients.map((c) => ({ ...c, rights: 'propose' as const })) };
  const after = await Promise.all([keeper.save(next), keeper.save(next)]);
  assert.deepEqual(
    [store.calls, after],
    [
      ['list', 'change grant-1 propose'],
      [next, next],
    ],
  );
});

void test('the page is drawn only once what it opens with is in, each state in the order it came', async () => {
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
