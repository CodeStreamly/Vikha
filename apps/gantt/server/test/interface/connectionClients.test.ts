// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two AI clients one person let in: each is told, moved and ended by itself, from the Settings of whichever of its
 * workspaces the person is in.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { QUILLBROOK } from '../hostBrowser.ts';
import {
  IN_ACME,
  IN_QUILLBROOK,
  letIntoBoth,
  makePlaceRow,
  makeQuillbrookRow,
  reachIn,
  standing,
  toConnections,
  type LettingIn,
} from '../lettingIn.ts';

/** The client let into both workspaces, and another of Ola's, `client-8`, let into Acme alone to read. */
async function twoClients(): Promise<LettingIn> {
  const made = await letIntoBoth();
  const { grants } = made.store;
  const first = grants.get('client-2');
  assert.ok(first);
  grants.set('client-8', { ...first, id: 'client-8', client: 'client-7', connection: 'client-8', rights: 'read' });
  return made;
}

test('AC6: of two clients of one person each is told where it works itself', async () => {
  const { browser } = await twoClients();
  assert.deepEqual(reachIn(await toConnections(browser)), [
    { places: [makePlaceRow({ rights: 'propose' }), makeQuillbrookRow({ rights: 'read' })], elsewhere: undefined },
    { places: [makePlaceRow({ rights: 'read' }), makeQuillbrookRow()], elsewhere: undefined },
  ]);
});

test('AC5: one client moved leaves the other of the same person where it was', async () => {
  const { browser, store } = await twoClients();
  const [was, workspaces] = [[{ id: 'workspace-1', rights: 'read' }], [IN_QUILLBROOK]];
  const { status } = await toConnections(browser, {
    ...{ path: '/client-8/places', method: 'PUT' },
    body: { was, workspaces },
  });
  assert.deepEqual(
    [status, standing(store)],
    [200, ['workspace-1 propose Ola', 'quill-1 read Ola', 'quill-1 read Ola']],
  );
});

test('AC6: ended everywhere from a workspace added later, the client is out of all, and the other one stays', async () => {
  const { browser, store } = await twoClients();
  const path = '/client-2-quill-1/everywhere';
  const { status } = await toConnections(browser, { path, method: 'DELETE', origin: QUILLBROOK });
  assert.deepEqual([status, standing(store)], [200, ['workspace-1 read Ola']]);
});

test('AC5: moved from a workspace added later, the whole client moves', async () => {
  const { browser, store } = await twoClients();
  const body = { was: [IN_ACME, IN_QUILLBROOK], workspaces: [IN_QUILLBROOK] };
  const path = '/client-2-quill-1/places';
  const { status } = await toConnections(browser, { path, method: 'PUT', body, origin: QUILLBROOK });
  assert.deepEqual([status, standing(store)], [200, ['quill-1 read Ola', 'workspace-1 read Ola']]);
});
