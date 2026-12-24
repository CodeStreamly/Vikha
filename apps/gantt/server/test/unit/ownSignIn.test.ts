// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The copy's own client while the copy runs: kept, replaced and removed one after the other, each held at once. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { OwnSignIn } from '../../src/application/ownSignIn.ts';
import { MemoryAccounts } from '../connecting.ts';
import { makeCopyClient, makeGoogle } from '../ownSignIn.ts';
import { makePassing, makeToTry, MemoryClients, takeIntoUse } from '../signInClients.ts';

/** The client a sign-in started now would be with; null when there is none. */
function clientNow(own: OwnSignIn): string | null {
  const asked = { challenge: 'challenge-1', state: 'state-1', nonce: 'nonce-1' };
  const url = own.identities()?.startUrl('google', 'http://127.0.0.1:63300/auth/back', asked);
  return url === undefined ? null : new URL(url).searchParams.get('client_id');
}

/** The copy's own sign-in over these clients. */
function openOver(clients: MemoryClients): Promise<OwnSignIn> {
  return OwnSignIn.open(clients, (client) => ({
    identities: makeGoogle(undefined, { client }).google,
    calendars: new MemoryAccounts(client.id),
  }));
}

test('a copy that keeps no client has no sign-in until one is kept, then the one kept last, then none once removed', async () => {
  const clients = new MemoryClients();
  const own: OwnSignIn = await openOver(clients);
  const seen = [clientNow(own)];
  await takeIntoUse(own, clients.trials);
  seen.push(clientNow(own));
  await takeIntoUse(own, clients.trials, makeCopyClient({ id: 'client-2' }));
  seen.push(clientNow(own));
  await own.remove();
  assert.deepEqual([...seen, clientNow(own)], [null, 'client-1', 'client-2', null]);
});

test('#427: calendars are connected with the client kept now, and with none once it is removed', async () => {
  const clients = new MemoryClients(makeCopyClient());
  const own: OwnSignIn = await openOver(clients);
  const seen = [own.calendars()?.client];
  await takeIntoUse(own, clients.trials, makeCopyClient({ id: 'client-2' }));
  seen.push(own.calendars()?.client);
  await own.remove();
  assert.deepEqual([...seen, own.calendars()], ['client-1', 'client-2', null]);
});

test('a client kept before the start signs people in from the start', async () => {
  assert.equal(clientNow(await openOver(new MemoryClients(makeCopyClient()))), 'client-1');
});

test('of changes made at once the last one asked for is the one held, however long each takes', async () => {
  const clients = new MemoryClients();
  const own: OwnSignIn = await openOver(clients);
  const first = Promise.withResolvers<undefined>();
  const { attempt } = await clients.trials.keep(makeToTry(), 'Dana');
  clients.until = first.promise;
  const changes = [own.keep(attempt, makePassing()), own.remove()];
  first.resolve(undefined);
  await Promise.all(changes);
  assert.deepEqual([clientNow(own), clients.client], [null, null]);
});

test('a change that fails is told to its caller, holds what was held, and lets the next one through', async () => {
  const clients = new MemoryClients(makeCopyClient());
  const own: OwnSignIn = await openOver(clients);
  clients.until = Promise.reject(new Error('the database is away'));
  await assert.rejects(own.remove(), /the database is away/);
  const held = clientNow(own);
  clients.until = Promise.resolve(undefined);
  await own.remove();
  assert.deepEqual([held, clientNow(own)], ['client-1', null]);
});

test('a trial replaced since is not taken into use, and the client in use stays the one held', async () => {
  const clients = new MemoryClients(makeCopyClient());
  const own: OwnSignIn = await openOver(clients);
  const { attempt } = await clients.trials.keep(makeToTry(), 'Dana');
  const next = await clients.trials.keep(makeToTry({ id: 'client-3' }), 'Dana');
  const isLateTaken = await own.keep(attempt, makePassing());
  const held = [clientNow(own), own.inUse()?.id];
  const isTaken = await own.keep(next.attempt, makePassing());
  assert.deepEqual([isLateTaken, held, isTaken, own.inUse()?.id], [false, ['client-1', 'client-1'], true, 'client-3']);
});
