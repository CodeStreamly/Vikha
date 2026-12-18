// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a local copy by name: its one person is its owner, gets the demo in an empty copy, owns a workspace nobody
 * owned, enters as the owner of one that has one, and is named by the name they typed.
 *
 * @remarks
 * The copy is in memory (`test/copying.ts`): its kept workspace has the fixtures' team, Dana (dev-1, with her email)
 * and Pat (pm-1, with none), and no owner yet; the demo's PM seat is pm-1.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { EntryService } from '../../src/application/entry.ts';
import { openCopy, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makePersonNamed } from '../signingIn.ts';

test('the one person of an empty local copy gets the demo as its owner, in its PM seat, under the name typed', async () => {
  const memory = await openCopy();
  const entered = await new EntryService(memory.copy).enter('Ola Berg');
  assert.deepEqual(
    [entered, memory.store.kept?.name, memory.store.kept?.settings.owner],
    [
      makePersonNamed({ name: 'Ola Berg', email: 'owner@vikha.localhost', member: 'pm-1' }),
      'Demo',
      'owner@vikha.localhost',
    ],
  );
});

test('a local copy whose workspace nobody owns is owned by the person entering, from then on', async () => {
  const memory = await openKeptCopy();
  const entered = await new EntryService(memory.copy).enter('Ola Berg');
  assert.deepEqual(
    [entered, memory.store.kept?.settings.owner],
    [makePersonNamed({ name: 'Ola Berg', email: 'owner@vikha.localhost', member: null }), 'owner@vikha.localhost'],
  );
});

test("a local copy whose workspace has an owner is entered as that owner, the owner's place on the team kept", async () => {
  const memory = await openKeptCopy();
  await memory.copy.enter(makeEmail());
  const entered = await new EntryService(memory.copy).enter('Ola Berg');
  assert.deepEqual(
    [entered, memory.store.kept?.settings.owner],
    [makePersonNamed({ name: 'Ola Berg' }), 'dana@acme.example'],
  );
});

test('the person entered is named by the name kept and passes as signed in by name, and nobody once the copy is empty', async () => {
  const [kept, empty] = [await openKeptCopy(), await openCopy()];
  await new EntryService(kept.copy).enter('Ola Berg');
  const [entered, gone] = [new EntryService(kept.copy), new EntryService(empty.copy)];
  assert.deepEqual(
    [await entered.viewer('Ola'), await entered.signedIn('Ola'), await gone.viewer('Ola'), await gone.signedIn('Ola')],
    [
      makePersonNamed({ name: 'Ola', email: 'owner@vikha.localhost', member: null }),
      {
        id: 'owner@vikha.localhost',
        email: 'owner@vikha.localhost',
        name: 'Ola',
        picture: null,
        emailVerified: true,
        domain: null,
        ways: ['name'],
      },
      null,
      null,
    ],
  );
});
