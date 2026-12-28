// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections of an open page: nothing until the clients are in, then the clients as last read or changed,
 * the page drawn again each time, a refused change told to GanttApp.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttAppProps } from '../../../../design-system/index.d.ts';
import { ConnectionsKeeper } from '../../../src/application/connections.ts';
import type { Connection } from '../../../src/application/ports.ts';
import { openClients } from '../../../src/presentation/connections.ts';
import { fakeConnections, makeConnection, makeSigning } from '../../connecting.ts';
import { reporter } from '../../fixtures.ts';

/** Where the page is, and where agents connect to it. */
const [ORIGIN, URL] = ['https://vikha.acme.example', 'https://vikha.acme.example/mcp'];

/** The clients and their rights the props show; null when Settings has no Connections part. */
function shownIn({ mcp }: Pick<GanttAppProps, 'mcp'>): string[] | null {
  return mcp?.clients.map((client) => [client.id, client.rights].join(' ')) ?? null;
}

/** An open page over a store of these clients, and what each draw of it showed. */
function makeOpened(
  clients: Connection[],
  failure: Error | null = null,
  failing: 'every call' | 'changes' = 'every call',
) {
  const [store, seen, drawn] = [fakeConnections(clients, failure, failing), reporter(), [] as (string[] | null)[]];
  const redraw = (): void => {
    drawn.push(shownIn(here.props()));
  };
  const here = openClients(new ConnectionsKeeper(store, ORIGIN), { reporter: seen, redraw, signing: makeSigning() });
  return { store, seen, drawn, here };
}

void test('AC2: Settings has no Connections part until the clients are in, and the page is drawn with them then', async () => {
  const { here, drawn } = makeOpened([makeConnection()]);
  const before = here.props();
  await here.opened;
  assert.deepEqual([before, drawn, here.props().mcp?.url], [{}, [['grant-1 read']], URL]);
});

void test('AC3: a client let in since is shown once the clients are read again, on another state than the one before', async () => {
  const { here, store, drawn } = makeOpened([makeConnection()]);
  await here.opened;
  const before = here.props().mcp;
  store.list = () => Promise.resolve({ clients: [makeConnection(), makeConnection({ id: 'grant-2' })], home: null });
  await here.again();
  assert.deepEqual([drawn.at(-1), here.props().mcp === before], [['grant-1 read', 'grant-2 read'], false]);
});

void test('AC3: read again before the first clients are in, they are read after them', async () => {
  const { here, store } = makeOpened([makeConnection()]);
  await here.again();
  assert.deepEqual(store.calls, ['list', 'list']);
});

void test('AC5: a change is kept and drawn as the server answers it, so the next one starts from every client let in', async () => {
  const { here, store, drawn } = makeOpened([makeConnection()]);
  await here.opened;
  const { mcp, onMcpSave } = here.props();
  store.change = () =>
    Promise.resolve({
      clients: [makeConnection({ rights: 'propose' }), makeConnection({ id: 'grant-2' })],
      home: null,
    });
  await onMcpSave?.({ url: URL, clients: (mcp?.clients ?? []).map((c) => ({ ...c, rights: 'propose' })) });
  assert.deepEqual(drawn.at(-1), ['grant-1 propose', 'grant-2 read']);
});

void test('AC4: a refused change rejects with the server’s reason and leaves the clients as they were', async () => {
  const { here, drawn } = makeOpened([makeConnection()], new Error('This client is not connected any more'), 'changes');
  await here.opened;
  const save = here.props().onMcpSave?.({ url: URL, clients: [] });
  await assert.rejects(save ?? Promise.resolve(), { message: 'This client is not connected any more' });
  assert.deepEqual([shownIn(here.props()), drawn.length], [['grant-1 read'], 1]);
});

void test('AC6: clients the server did not give leave Settings without a Connections part, and are not asked for again', async () => {
  const { here, store, seen } = makeOpened([], new Error('You may not edit the settings of this workspace'));
  await here.opened;
  await here.again();
  assert.deepEqual([here.props(), store.calls, seen.reports.length], [{}, ['list'], 1]);
});
