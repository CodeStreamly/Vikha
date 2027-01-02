// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's icon, kept in its settings, leaves a real PostgreSQL only for a person who is shown it: not with one
 * invitation read, nor with the question whether any waits, nor with the tracker's settings held for a save, nor with
 * the question whose the workspace is.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { trackerHeld } from '../../src/infrastructure/database/trackerRead.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { digestOf, makeSentInvitation } from '../inviting.ts';
import { makeIcon, makeKey, makeWorkspaceSettings } from '../workspaces.ts';
import { bytesCounted } from './bytesRead.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';
import { startedBeside } from './startedBeside.ts';

/** How many bytes the database sends while a call runs. */
const bytesOf = bytesCounted();

/** The second it is, before any invitation here runs out. */
const NOW = 1_800_000_000;

/** What one row with no icon may bring, with the names of its columns. */
const LITTLE = 2000;

/** What was brought, told: little, or how much when it is no less than that. */
const amount = (bytes: number): string => (bytes < LITTLE ? 'little' : `${String(bytes)} bytes`);

/** Acme with an icon of 200 kilobytes, Omar invited into it three times: the store and Acme's id. */
async function invitedThrice(db: Kysely<Database>): Promise<{ store: DbInvitations; acme: string }> {
  const [acme] = await twoWorkspaces(db);
  await sql`UPDATE workspaces SET settings = settings || jsonb_build_object('logo', ${makeIcon(200_000)}::text)
    WHERE id = ${acme}::uuid`.execute(db);
  const store = new DbInvitations(db);
  await store.send(acme, makeSentInvitation('one'));
  await store.send(acme, makeSentInvitation('two'));
  await store.send(acme, makeSentInvitation('three'));
  return { store, acme };
}

test('one invitation read, and whether any waits, bring no icon, however many were sent; the list a person sees does', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await invitedThrice(db);
    const omar = makeEmail('omar');
    const brought = [
      await bytesOf(() => store.withDigest(digestOf('two'))),
      await bytesOf(() => store.lastTo(acme, omar)),
      await bytesOf(() => store.hasOpen(omar, NOW)),
    ];
    assert.deepEqual(brought.map(amount), ['little', 'little', 'little']);
    assert.deepEqual(
      (await store.openTo(omar, NOW)).map(({ logo }) => logo),
      [makeIcon(200_000)],
    );
  });
});

test('of the invitations to one address the last sent is the one read, the ones before it withdrawn', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await invitedThrice(db);
    await store.send(acme, makeSentInvitation('four', { email: makeEmail('omar'), name: 'Omar R.' }));
    const last = await store.lastTo(acme, makeEmail('omar'));
    assert.deepEqual([last?.name, last?.isWithdrawn], ['Omar R.', false]);
  });
});

test('an invitation waits for its address until it runs out, is withdrawn or used, and for nobody else', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await invitedThrice(db);
    const [omar, ends] = [makeEmail('omar'), makeSentInvitation('three').expiresAt];
    const asked = [
      await store.hasOpen(omar, ends - 1),
      await store.hasOpen(omar, ends),
      await store.hasOpen(makeEmail('zora'), NOW),
    ];
    await store.redeemOpen(acme, omar, NOW);
    assert.deepEqual([asked, await store.hasOpen(omar, NOW)], [[true, false, false], false]);
  });
});

test('what a workspace is called and whose it is bring no icon, and are as its settings have them', async () => {
  await withMigrated(async (db) => {
    const { acme } = await invitedThrice(db);
    const workspaces = new DbWorkspaces(db, new Sealer(makeKey()));
    const asked = (): ReturnType<DbWorkspaces['owned']> => workspaces.owned(acme);
    const first = await asked();
    await workspaces.keepOwner(acme, makeEmail('nadia'));
    const then = await asked();
    assert.deepEqual([first?.name, first?.settings.owner, then?.settings.owner], ['Acme', null, makeEmail('nadia')]);
    assert.equal(amount(await bytesOf(asked)), 'little');
  });
});

test('the tracker’s settings held for a save bring no icon, and the workspace’s row waits for that save', async () => {
  await withMigrated(async (db) => {
    const { acme } = await invitedThrice(db);
    const at = { db, scope: scopeFor(acme) };
    assert.equal(amount(await bytesOf(() => trackerHeld(at))), 'little');
    assert.deepEqual(await trackerHeld(at), makeWorkspaceSettings().tracker);
    const save = (): Promise<unknown> =>
      sql`UPDATE workspaces SET updated_at = now() WHERE id = ${acme}::uuid`.execute(db);
    const { done, hasWaited } = await startedBeside(db, (trx) => trackerHeld({ ...at, db: trx }), save);
    await done;
    assert.equal(hasWaited, true);
  });
});
