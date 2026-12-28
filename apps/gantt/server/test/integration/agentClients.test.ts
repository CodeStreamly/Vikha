// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two AI clients of one person in the same workspaces of a real PostgreSQL: what is done to the one leaves the other's
 * grants and tokens as they were.
 */
import assert from 'node:assert/strict';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { withMigrated } from './databases.ts';
import { addingLumen, dana, digestOf, LetIn, NOW } from './letIn.ts';

/** The client let into Acme, to be moved into Lumen Works too, and another of Dana's in both, with the tokens 11 and 12. */
async function besideOther(db: Kysely<Database>) {
  const made = await addingLumen(db);
  const other = new LetIn(db, 'd');
  await other.into([dana(made.acme), dana(made.lumen)], 11);
  const theirs = async () => [
    await other.grants(),
    await other.whole.token(digestOf(11), NOW),
    await other.whole.token(digestOf(12), NOW),
  ];
  return { ...made, theirs, before: await theirs() };
}

test('AC5: a client moved into a workspace takes no token of the other client there, and gives it none', async () => {
  await withMigrated(async (db) => {
    const { client, asked, theirs, before } = await besideOther(db);
    const isMoved = await client.whole.move(asked);
    assert.deepEqual([isMoved, await client.worksIn(1), await client.worksIn(2), await theirs()], [true, 2, 2, before]);
  });
});

test('AC5: a client let in anew, or disconnected, leaves the other where it was', async () => {
  await withMigrated(async (db) => {
    const { client, acme, theirs, before } = await besideOther(db);
    const again = await client.into([dana(acme)], 3);
    const letIn = await theirs();
    await client.whole.disconnect(again);
    assert.deepEqual([letIn, await theirs(), await client.grants()], [before, before, []]);
  });
});

test('AC5: a client told of is told by its own grants, the first started first', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen, asked } = await besideOther(db);
    await client.whole.move({ ...asked, at: asked.at - 60 });
    assert.deepEqual(
      (await client.grants()).map(({ workspace, connectedAt }) => [workspace, connectedAt]),
      [
        [lumen, asked.at - 60],
        [acme, asked.at],
      ],
    );
  });
});
