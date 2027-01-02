// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace moved to another address on a real PostgreSQL (#387): the address it left leads to it until another
 * workspace takes it, and goes with the workspace.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { Workspace } from '../../src/domain/workspace.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaceAddresses } from '../../src/infrastructure/database/workspaceAddresses.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceChanging, makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { withMigrated } from './databases.ts';
import { untilWaiting } from './waiting.ts';

/** A copy that holds Acme at `acme`: its store, Acme, its moves, and which workspace each address leads to. */
interface Moving {
  readonly store: DbWorkspaces;
  readonly acme: Workspace;
  readonly move: (workspace: Workspace, ...to: readonly string[]) => Promise<void>;
  readonly led: (...addresses: readonly string[]) => Promise<(string | null)[]>;
}

/** Acme kept in this database, as {@link Moving}. */
async function makeMoving(db: Kysely<Database>): Promise<Moving> {
  const [store, addresses] = [new DbWorkspaces(db, new Sealer(makeKey())), new DbWorkspaceAddresses(db)];
  const acme = await store.keepBeside(makeWorkspaceDraft(), 'acme');
  const entry = { by: makeEmail('nadia'), comment: '', summary: 'Address changed' };
  const move: Moving['move'] = async (workspace, ...to) => {
    for (const address of to) await store.change(workspace.id, makeWorkspaceChanging({ address }, entry));
  };
  return { store, acme, move, led: (...asked) => Promise.all(asked.map((address) => addresses.idAt(address))) };
}

test('AC5: every address a workspace had leads to it, and it is read back at the one it has now', async () => {
  await withMigrated(async (db) => {
    const { store, acme, move, led } = await makeMoving(db);
    await move(acme, 'lumen', 'lumen-works');
    assert.deepEqual(
      [await led('acme', 'lumen', 'lumen-works', 'nobody'), (await store.byId(acme.id))?.address],
      [[acme.id, acme.id, acme.id, null], 'lumen-works'],
    );
  });
});

test('AC5: an address left is free, and leads to the workspace that takes it, new or moved there', async () => {
  await withMigrated(async (db) => {
    const { store, acme, move, led } = await makeMoving(db);
    await move(acme, 'lumen', 'lumen-works');
    const isFree = await store.isAddressFree('acme');
    const made = await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), 'acme');
    await move(made, 'lumen');
    assert.deepEqual([isFree, await led('acme', 'lumen', 'lumen-works')], [true, [made.id, made.id, acme.id]]);
  });
});

test('a workspace that takes back an address it left has it again, the one between leading to it', async () => {
  await withMigrated(async (db) => {
    const { store, acme, move, led } = await makeMoving(db);
    await move(acme, 'lumen', 'acme');
    const rows = await db.selectFrom('workspace_former_addresses').select('address').execute();
    assert.deepEqual(
      [(await store.byId(acme.id))?.address, await led('acme', 'lumen'), rows],
      ['acme', [acme.id, acme.id], [{ address: 'lumen' }]],
    );
  });
});

test('AC3: an address another workspace has is refused, and neither workspace moves', async () => {
  await withMigrated(async (db) => {
    const { store, acme, move, led } = await makeMoving(db);
    const studio = await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), 'studio');
    await assert.rejects(move(studio, 'acme'), { name: 'AddressTakenError' });
    assert.deepEqual(
      [await led('acme', 'studio'), await db.selectFrom('workspace_former_addresses').select('id').execute()],
      [[acme.id, studio.id], []],
    );
  });
});

test('a move that waits for a save in its workspace holds up no other workspace made meanwhile', async () => {
  await withMigrated(async (db) => {
    const { store, acme, move, led } = await makeMoving(db);
    const { made, moving } = await db.transaction().execute(async (trx) => {
      await sql`SELECT id FROM workspaces WHERE id = ${acme.id}::uuid FOR KEY SHARE`.execute(trx);
      const started = { done: move(acme, 'lumen') };
      await untilWaiting(trx);
      return { made: await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), 'studio'), moving: started };
    });
    await moving.done;
    assert.deepEqual(await led('studio', 'lumen', 'acme'), [made.id, acme.id, acme.id]);
  });
});

test('an address made from a name leaves an old link be, and a deleted workspace leaves none', async () => {
  await withMigrated(async (db) => {
    const { store, acme, move, led } = await makeMoving(db);
    await move(acme, 'lumen');
    const named = await store.keepBeside(makeWorkspaceDraft(), null);
    const before = await led('acme');
    await store.wipe(acme.id);
    assert.deepEqual([named.address, before, await led('acme', 'lumen')], ['acme-2', [acme.id], [null, null]]);
  });
});
