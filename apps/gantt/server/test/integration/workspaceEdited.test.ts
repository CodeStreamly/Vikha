// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of a workspace on a real PostgreSQL: of two at once the second waits for the first and is made of what it
 * left; one that refuses, or finds the workspace gone, keeps nothing; each write leaves the row at another keeping; and
 * a save of what the workspace keeps goes on beside a change of its settings.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import {
  makeWorkspaceChanging,
  makeKey,
  makeTeamToml,
  makeWorkspaceDraft,
  makeWorkspaceSecrets,
} from '../workspaces.ts';
import { withMigrated } from './databases.ts';
import { untilWaiting } from './waiting.ts';

/** Why a change was made. */
const ENTRY: WorkspaceEntry = { by: makeEmail('nadia'), comment: '', summary: 'Changed' };

/** The store over this database, and Acme kept in it. */
async function makeAcme(db: Kysely<Database>): Promise<{ readonly store: DbWorkspaces; readonly acme: Workspace }> {
  const store = new DbWorkspaces(db, new Sealer(makeKey()));
  return { store, acme: await store.keepBeside(makeWorkspaceDraft(), 'acme') };
}

/** How many lines the workspaces' history has. */
async function linesIn(db: Kysely<Database>): Promise<number> {
  const { rows } = await sql<{ lines: number }>`SELECT count(*)::int AS lines FROM workspace_log`.execute(db);
  return rows[0]?.lines ?? -1;
}

test('a rename that waits for the save of a token keeps the token: it is made of the row as that save left it', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await makeAcme(db);
    const typed = makeWorkspaceSecrets({ trackerToken: 'token-2' });
    const sealed = new Sealer(makeKey()).seal(JSON.stringify(typed));
    const { renaming } = await db.transaction().execute(async (trx) => {
      await sql`UPDATE workspaces SET secrets = ${sealed}, updated_at = now() WHERE id = ${acme.id}::uuid`.execute(trx);
      const started = store.change(acme.id, makeWorkspaceChanging({ name: 'Lumen Works' }, ENTRY));
      await untilWaiting(trx);
      return { renaming: started };
    });
    await renaming;
    const read = await store.byId(acme.id);
    assert.deepEqual([read?.name, read?.secrets], ['Lumen Works', typed]);
  });
});

test('a change that waits for the delete of its workspace is refused in words, and keeps no line', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await makeAcme(db);
    const { saving } = await db.transaction().execute(async (trx) => {
      await sql`DELETE FROM workspaces WHERE id = ${acme.id}::uuid`.execute(trx);
      const refused = assert.rejects(store.change(acme.id, makeWorkspaceChanging({ name: 'Lumen Works' }, ENTRY)), {
        name: 'RefusedError',
      });
      await untilWaiting(trx);
      return { saving: refused };
    });
    await saving;
    assert.equal(await linesIn(db), 0);
  });
});

test('a change to an address another workspace has keeps nothing of it, its name neither', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await makeAcme(db);
    await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), 'studio');
    const taking = store.change(acme.id, makeWorkspaceChanging({ name: 'Lumen Works', address: 'studio' }, ENTRY));
    await assert.rejects(taking, { name: 'AddressTakenError' });
    const read = await store.byId(acme.id);
    assert.deepEqual([read?.name, read?.address, await linesIn(db)], ['Acme', 'acme', 0]);
  });
});

test('every write of the workspace leaves it at another keeping, a change that makes nothing at the one it was', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await makeAcme(db);
    const keepings = [await store.keepingOf(acme.id)];
    const renamed = await store.change(acme.id, makeWorkspaceChanging({ name: 'Lumen Works' }, ENTRY));
    keepings.push(await store.keepingOf(acme.id));
    await store.keepTeam(acme.id, makeTeamToml());
    keepings.push(await store.keepingOf(acme.id));
    await store.keepOwner(acme.id, makeEmail('omar'));
    keepings.push(await store.keepingOf(acme.id));
    const nothing = await store.change(acme.id, () => null);
    assert.deepEqual(
      [new Set(keepings).size, renamed.over, renamed.keeping, nothing.keeping, nothing.over],
      [4, keepings[0], keepings[1], keepings[3], keepings[3]],
    );
  });
});

test('a save in the workspace is done while a change of its settings is not over yet', async () => {
  await withMigrated(async (db) => {
    const { store, acme } = await makeAcme(db);
    const { renaming } = await db.transaction().execute(async (trx) => {
      await sql`LOCK TABLE workspace_log IN EXCLUSIVE MODE`.execute(trx);
      const started = store.change(acme.id, makeWorkspaceChanging({ name: 'Lumen Works' }, ENTRY));
      await untilWaiting(trx);
      await new DbProjects(db, scopeFor(acme.id)).add(() => ({ project: makeHarbor(), step: makeMade() }), null);
      return { renaming: started };
    });
    await renaming;
    const kept = await new DbProjects(db, scopeFor(acme.id)).all();
    assert.deepEqual([(await store.byId(acme.id))?.name, kept.length], ['Lumen Works', 1]);
  });
});
