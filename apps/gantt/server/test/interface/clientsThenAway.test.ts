// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of a connected client that was kept is told as one that may have been when the clients could not be listed
 * after it, and what kept nothing is told to be asked for again.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { awayAfter, cameOf, MAYBE_KEPT, NOT_KEPT, type Came, type Save } from '../awayAfter.ts';
import { IN_ACME, IN_QUILLBROOK, letIntoBoth, standing, toConnections } from '../lettingIn.ts';

/** A client let into both workspaces changed so by Ola, who let it in, kept by this method of the store. */
async function clientChanged(method: string, asked: Parameters<typeof toConnections>[1]): Promise<Came> {
  const { browser, store } = await letIntoBoth();
  const before = standing(store).join();
  awayAfter([store, method], [store, 'letInBy']);
  return cameOf(await toConnections(browser, asked), standing(store).join() !== before);
}

/** What Ola changes of a client. */
const CLIENTS: readonly Save[] = [
  [
    'the rights of a client',
    () => clientChanged('setRights', { path: '/client-2', method: 'PUT', body: { rights: 'read' } }),
  ],
  ['a client disconnected', () => clientChanged('revokeGrant', { path: '/client-2', method: 'DELETE' })],
  [
    'a client moved',
    () => {
      const body = { was: [IN_ACME, IN_QUILLBROOK], workspaces: [IN_QUILLBROOK] };
      return clientChanged('move', { path: '/client-2/places', method: 'PUT', body });
    },
  ],
  [
    'a client disconnected everywhere',
    () => clientChanged('disconnect', { path: '/client-2/everywhere', method: 'DELETE' }),
  ],
];

test.each(CLIENTS)('%s is told as maybe kept when the clients could not be listed after it', async (_name, came) => {
  assert.deepEqual(await came(), MAYBE_KEPT);
});

test('what kept nothing is told to be asked for again when the clients could not be read', async () => {
  const { browser, store } = await letIntoBoth();
  const before = standing(store);
  const back = awayAfter([store, 'letInBy'], [store, 'letInBy']);
  const first = await toConnections(browser);
  const listed = await toConnections(browser);
  back();
  awayAfter([store, 'move'], [store, 'beside']);
  const body = { was: [IN_ACME], workspaces: [IN_QUILLBROOK] };
  const moved = await toConnections(browser, { path: '/client-2/places', method: 'PUT', body });
  assert.deepEqual([first.status, cameOf(listed, false), cameOf(moved, false)], [200, NOT_KEPT, NOT_KEPT]);
  assert.deepEqual(standing(store), before);
});
