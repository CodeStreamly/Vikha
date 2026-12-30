// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Settings → Connections: a client's workspaces, moved as a whole set, and its connection ended everywhere. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConnectionsKeeper, PlacesChangedError } from '../../../src/application/connections.ts';
import type { Connection } from '../../../src/application/ports.ts';
import type { McpState } from '../../../../design-system/index.d.ts';
import { fakeConnections, makeConnection, makeMove, makePlace } from '../../connecting.ts';

/** The Acme Agent in Acme, to read, Lumen Works known to the browser too; `over` changes some of it. */
function makePlaced(over: Partial<Connection> = {}): Connection {
  return makeConnection({ places: [makePlace({ rights: 'read' }), makePlace({ id: 'lumen-1' })], ...over });
}

/** From Acme alone to both workspaces. */
const MOVE = makeMove();

/** A keeper that read these clients, and its store. */
async function makeRead(clients: Connection[], failure: Error | null = null) {
  const store = fakeConnections(clients, failure, 'changes');
  const keeper = new ConnectionsKeeper(store, 'https://vikha.acme.example');
  await keeper.read();
  return { store, keeper };
}

/** Each client of a state with its rights in each of its workspaces. */
function rightsIn({ clients }: McpState): unknown[] {
  return clients.map(({ id, places }) => [id, places?.map(({ rights }) => rights)]);
}

void test('AC5: a client is shown once with its workspaces, and elsewhere only when it works there', async () => {
  const { keeper } = await makeRead([makePlaced({ elsewhere: true }), makePlaced({ id: 'grant-2' }), makeConnection()]);
  assert.deepEqual(
    keeper.shown().clients.map((client) => [client.places?.length, client.elsewhere, 'places' in client]),
    [
      [2, true, true],
      [2, undefined, true],
      [undefined, undefined, false],
    ],
  );
});

void test('AC5: a client that works in one workspace alone is shown so, and no other', async () => {
  const { keeper } = await makeRead([makeConnection({ alone: true }), makeConnection({ id: 'grant-2' })]);
  assert.deepEqual(
    keeper.shown().clients.map((client) => ['alone' in client, client.alone]),
    [
      [true, true],
      [false, undefined],
    ],
  );
});

void test('AC6: a move is asked for after the calls before it, and the clients are then as the server kept them', async () => {
  const { store, keeper } = await makeRead([makePlaced()]);
  const [, after] = await Promise.all([keeper.read(), keeper.move('grant-1', MOVE)]);
  assert.deepEqual(store.calls, ['list', 'list', 'move grant-1 [acme-1 read] -> [acme-1 read, lumen-1 propose]']);
  assert.deepEqual([rightsIn(after), keeper.shown()], [[['grant-1', ['read', 'propose']]], after]);
});

void test('AC6: a client ended everywhere is gone from the clients, the others stay', async () => {
  const { store, keeper } = await makeRead([makePlaced(), makePlaced({ id: 'grant-2' })]);
  const after = await keeper.end('grant-1');
  assert.deepEqual([store.calls.at(-1), rightsIn(after)], ['end grant-1', [['grant-2', ['read', null]]]]);
  assert.deepEqual(keeper.shown(), after);
});

void test('AC6: a move refused because the workspaces changed leaves the client with them as they are', async () => {
  const fresh = [makePlace({ rights: 'propose' })];
  const { keeper } = await makeRead(
    [makePlaced(), makePlaced({ id: 'grant-2' })],
    new PlacesChangedError('Moved', fresh),
  );
  await assert.rejects(keeper.move('grant-1', MOVE), { name: 'PlacesChangedError', kind: 'changed', message: 'Moved' });
  assert.deepEqual(rightsIn(keeper.shown()), [
    ['grant-1', ['propose']],
    ['grant-2', ['read', null]],
  ]);
});

void test('AC6: one that proves to work nowhere is gone; one that works elsewhere stays, and another in none is left alone', async () => {
  const changed = new PlacesChangedError('Moved', [makePlace()]);
  const none = makePlaced({ id: 'grant-2', places: [makePlace()] });
  const { keeper } = await makeRead([makePlaced(), none], changed);
  await assert.rejects(keeper.move('grant-1', MOVE), { kind: changed.kind, message: 'Moved' });
  const { keeper: other } = await makeRead([makePlaced({ elsewhere: true })], changed);
  await assert.rejects(other.move('grant-1', MOVE), changed);
  assert.deepEqual([rightsIn(keeper.shown()), rightsIn(other.shown())], [[['grant-2', [null]]], [['grant-1', [null]]]]);
});

void test('AC6: a move refused for any other reason leaves the clients as they were', async () => {
  const { keeper } = await makeRead([makePlaced()], new Error('HTTP 500'));
  const before = keeper.shown();
  await assert.rejects(keeper.move('grant-1', MOVE), /HTTP 500/u);
  assert.deepEqual(keeper.shown(), before);
});

/** From Acme to Lumen Works, and on to both. */
const [LEFT, BACK] = [
  { was: MOVE.was, workspaces: [{ id: 'lumen-1', rights: 'read' as const }] },
  { was: [{ id: 'lumen-1', rights: 'read' as const }], workspaces: MOVE.workspaces },
];

void test('AC6: a client taken out of the open workspace is the same one on the page, and the server is asked by its grant of then', async () => {
  const { store, keeper } = await makeRead([makePlaced({ key: 'client-2' })]);
  const states = [keeper.shown(), await keeper.move('client-2', LEFT), await keeper.move('client-2', BACK)];
  await keeper.end('client-2');
  assert.deepEqual(states.map(rightsIn), [
    [['client-2', ['read', null]]],
    [['client-2', [null, 'read']]],
    [['client-2', ['read', 'propose']]],
  ]);
  assert.deepEqual(store.calls, [
    'list',
    'move grant-1 [acme-1 read] -> [lumen-1 read]',
    'move grant-1-lumen-1 [lumen-1 read] -> [acme-1 read, lumen-1 propose]',
    'end grant-1-lumen-1',
  ]);
});

void test('AC6: two moves pressed one after the other ask by the grant the first left', async () => {
  const { store, keeper } = await makeRead([makePlaced({ key: 'client-2' })]);
  await Promise.all([keeper.move('client-2', LEFT), keeper.move('client-2', BACK)]);
  assert.match(store.calls.at(-1) ?? '', /^move grant-1-lumen-1 /u);
});

void test('AC6: rights changed and a client disconnected in the open workspace go by its grant there, whatever its key', async () => {
  const { store, keeper } = await makeRead([makePlaced({ key: 'client-2' }), makeConnection({ id: 'grant-2' })]);
  const { url, clients } = keeper.shown();
  await keeper.save({ url, clients: clients.map((client) => ({ ...client, rights: 'propose' })) });
  await keeper.save({ url, clients: [] });
  assert.deepEqual(store.calls.slice(1), [
    'change grant-1 propose',
    'change grant-2 propose',
    'revoke grant-1',
    'revoke grant-2',
  ]);
});

/** What is kept of a client moved by its key when the server says it stands so. */
async function refusedOver(place: ReturnType<typeof makePlace>) {
  const changed = new PlacesChangedError('Moved', [place]);
  const { keeper } = await makeRead([makePlaced({ key: 'client-2' })], changed);
  await assert.rejects(keeper.move('client-2', MOVE), changed);
  return rightsIn(keeper.shown());
}

void test('AC6: a move refused because the workspaces changed finds its client by the key, gone when it is in none', async () => {
  const kept = [await refusedOver(makePlace({ rights: 'propose' })), await refusedOver(makePlace())];
  assert.deepEqual(kept, [[['client-2', ['propose']]], []]);
});
