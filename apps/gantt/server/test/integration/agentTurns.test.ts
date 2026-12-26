// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two writes of one AI client's connection at the same moment on a real PostgreSQL: the second waits for the first and
 * finds all it left, and a workspace's delete neither stops them nor is stopped.
 */
import assert from 'node:assert/strict';
import { sql, type Transaction } from 'kysely';
import { test } from 'vitest';
import { redeemed } from '../../src/infrastructure/database/agentExchange.ts';
import { moved } from '../../src/infrastructure/database/agentMoves.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { holdToDelete } from '../../src/infrastructure/database/workspaceRow.ts';
import { makeCodePlace } from '../access.ts';
import { withMigrated } from './databases.ts';
import { addingLumen, digestOf, inBoth, NOW, tokensOf, type LetIn } from './letIn.ts';
import { untilWaiting } from './waiting.ts';

/** Delete the workspace, held for it already, as a delete does. */
async function deleted(trx: Transaction<Database>, id: string): Promise<void> {
  for (const table of ['agent_tokens', 'agent_codes', 'agent_grants', 'agent_clients']) {
    await sql`delete from ${sql.table(table)} where workspace_id = ${id}::uuid`.execute(trx);
  }
  await sql`delete from workspaces where id = ${id}::uuid`.execute(trx);
}

/** What the write answers when it begins while the workspace is being deleted, and waits for the delete. */
async function besideDelete<T>(db: LetIn['db'], id: string, write: () => Promise<T>): Promise<T> {
  const { waiting } = await db.transaction().execute(async (trx) => {
    await holdToDelete({ db: trx, scope: scopeFor(id) });
    const held = write();
    await untilWaiting(trx);
    await deleted(trx, id);
    return { waiting: held };
  });
  return waiting;
}

test('AC6: a connection ended while a workspace is added to it ends there too', async () => {
  await withMigrated(async (db) => {
    const { client, asked } = await addingLumen(db);
    const { ending } = await db.transaction().execute(async (trx) => {
      await moved(trx, asked);
      const held = client.whole.disconnect(asked.connection);
      await untilWaiting(trx);
      return { ending: held };
    });
    await ending;
    assert.deepEqual(await client.stands(), []);
  });
});

test.each([
  ['the same', true],
  ['out of all', false],
])('AC2: of two moves at once the second, %s, finds the connection elsewhere', async (_, isSame) => {
  await withMigrated(async (db) => {
    const { client, asked } = await addingLumen(db);
    const { second } = await db.transaction().execute(async (trx) => {
      await moved(trx, asked);
      const held = client.whole.move(isSame ? asked : { ...asked, to: [] });
      await untilWaiting(trx);
      return { second: held };
    });
    assert.deepEqual([await second, await client.stands()], [false, ['Acme read Dana', 'Lumen Works read Dana']]);
  });
});

test('AC5: of two codes of one client exchanged at once the client stands by the second alone', async () => {
  await withMigrated(async (db) => {
    const { client, acme, person } = await addingLumen(db);
    const places = [makeCodePlace({ workspace: acme, person })];
    const [one, other] = [await client.asked(places), await client.asked(places)];
    const { second } = await db.transaction().execute(async (trx) => {
      await redeemed(trx, { digest: one.digest, at: NOW, tokens: tokensOf(3) });
      const held = client.whole.redeem(other.digest, NOW, tokensOf(5));
      await untilWaiting(trx);
      return { second: held };
    });
    assert.deepEqual([await second, await client.stands(), await client.worksIn(3)], [['read'], ['Acme read Dana'], 0]);
  });
});

test('AC6: a code exchanged while one of its workspaces is being deleted lets the client into the other', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen, person } = await addingLumen(db);
    const { digest } = await client.asked([acme, lumen].map((workspace) => makeCodePlace({ workspace, person })));
    const rights = await besideDelete(db, acme, () => client.whole.redeem(digest, NOW, tokensOf(3)));
    assert.deepEqual([rights, await client.stands()], [['read'], ['Lumen Works read Dana']]);
  });
});

test('AC6: a refresh token turned while one of its workspaces is being deleted renews the client in the other', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    assert.deepEqual(await besideDelete(db, acme, () => client.whole.rotate(digestOf(2), tokensOf(3))), ['read']);
  });
});

test('AC2: a client is moved into no workspace that is being deleted, and stays where it was', async () => {
  await withMigrated(async (db) => {
    const { client, lumen, asked } = await addingLumen(db);
    const isMoved = await besideDelete(db, lumen, () => client.whole.move(asked));
    assert.deepEqual([isMoved, await client.stands()], [false, ['Acme read Dana']]);
  });
});
