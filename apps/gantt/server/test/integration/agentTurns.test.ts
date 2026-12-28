// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two writes of one AI client's connection at the same moment on a real PostgreSQL: the second waits for the first and
 * finds all it left, and a workspace's delete neither stops them nor is stopped.
 */
import assert from 'node:assert/strict';
import { sql, type Transaction } from 'kysely';
import { test } from 'vitest';
import { endedOf } from '../../src/infrastructure/database/agentEnds.ts';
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

/** One step of the transaction a write waits for. */
type Step = (trx: Transaction<Database>) => Promise<unknown>;

/** What the write answers when it begins after the first of these steps of a transaction, and waits for its end. */
async function behind<T>(db: LetIn['db'], [first, last]: readonly [Step, Step?], write: () => Promise<T>): Promise<T> {
  const { waiting } = await db.transaction().execute(async (trx) => {
    await first(trx);
    const held = write();
    await untilWaiting(trx);
    await last?.(trx);
    return { waiting: held };
  });
  return waiting;
}

/** What the write answers when it begins while the workspace is being deleted, and waits for the delete. */
function besideDelete<T>(db: LetIn['db'], id: string, write: () => Promise<T>): Promise<T> {
  const hold: Step = (trx) => holdToDelete({ db: trx, scope: scopeFor(id) });
  return behind(db, [hold, (trx) => deleted(trx, id)], write);
}

test('AC6: a connection ended while a workspace is added to it ends there too', async () => {
  await withMigrated(async (db) => {
    const { client, asked } = await addingLumen(db);
    await behind(db, [(trx) => moved(trx, asked)], () => client.whole.disconnect(asked.connection));
    assert.deepEqual(await client.stands(), []);
  });
});

test.each([
  ['the same', true],
  ['out of all', false],
])('AC2: of two moves at once the second, %s, finds the connection elsewhere', async (_, isSame) => {
  await withMigrated(async (db) => {
    const { client, asked } = await addingLumen(db);
    const isMoved = await behind(db, [(trx) => moved(trx, asked)], () =>
      client.whole.move(isSame ? asked : { ...asked, to: [] }),
    );
    assert.deepEqual([isMoved, await client.stands()], [false, ['Acme read Dana', 'Lumen Works read Dana']]);
  });
});

test('AC5: of two codes of one client exchanged at once the client stands by the second alone', async () => {
  await withMigrated(async (db) => {
    const { client, acme, person } = await addingLumen(db);
    const places = [makeCodePlace({ workspace: acme, person })];
    const [one, other] = [await client.asked(places), await client.asked(places)];
    const first: Step = (trx) => redeemed(trx, { digest: one.digest, at: NOW, tokens: tokensOf(3) });
    const second = await behind(db, [first], () => client.whole.redeem(other.digest, NOW, tokensOf(5)));
    assert.deepEqual([second, await client.stands(), await client.worksIn(3)], [['read'], ['Acme read Dana'], 0]);
  });
});

test('AC6: a connection ended while it is moved goes nowhere, though the person saw it nowhere', async () => {
  await withMigrated(async (db) => {
    const { client, asked } = await addingLumen(db);
    const ending: Step = (trx) => endedOf(trx, sql`connection_id = ${asked.connection}::uuid`, () => true);
    const isMoved = await behind(db, [ending], () => client.whole.move({ ...asked, was: [] }));
    assert.deepEqual([isMoved, await client.stands()], [false, []]);
  });
});

test('AC6: a code taken back while it is exchanged lets the client in nowhere', async () => {
  await withMigrated(async (db) => {
    const { client, lumen, person } = await addingLumen(db);
    const { digest } = await client.asked([makeCodePlace({ workspace: lumen, person })]);
    const back: Step = (trx) => sql`delete from agent_codes where digest = ${digest}`.execute(trx);
    const rights = await behind(db, [back], () => client.whole.redeem(digest, NOW, tokensOf(3)));
    assert.deepEqual([rights, await client.stands()], [[], ['Acme read Dana']]);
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
    assert.deepEqual(await besideDelete(db, acme, () => client.whole.rotate(digestOf(2), tokensOf(3), NOW)), ['read']);
  });
});

test('AC2: a client is moved into no workspace that is being deleted, and stays where it was', async () => {
  await withMigrated(async (db) => {
    const { client, lumen, asked } = await addingLumen(db);
    const isMoved = await besideDelete(db, lumen, () => client.whole.move(asked));
    assert.deepEqual([isMoved, await client.stands()], [false, ['Acme read Dana']]);
  });
});
