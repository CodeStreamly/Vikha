// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A renewal whose answer never reached the client, on a real PostgreSQL: the refresh token before goes on in every
 * workspace, what was issued for nobody is over, and the tokens from before this was recorded stay as they were.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { makeCodePlace } from '../access.ts';
import { withMigrated, rollBackThrough } from './databases.ts';
import { makeAgain } from './goingBack.ts';
import { addingLumen, digestOf, inBoth, LetIn, NOW, tokensOf } from './letIn.ts';

/** The migration that records it. */
const FILE = '20261228084018_agent_token_reached_its_client.sql';

/** A connection to both workspaces whose first renewal was lost, renewed again with the same token a night later. */
async function afterLostNight(db: Parameters<typeof inBoth>[0]) {
  const { client } = await inBoth(db);
  await client.whole.rotate(digestOf(2), tokensOf(3), NOW);
  const night = NOW + 28_800;
  return { client, night, again: await client.whole.rotate(digestOf(2), tokensOf(5), night) };
}

test('a lost answer leaves the refresh token renewing a night later, and what it was turned into is over', async () => {
  await withMigrated(async (db) => {
    const { client, night, again } = await afterLostNight(db);
    await client.whole.arrived(digestOf(3), night);
    const worked = await Promise.all([2, 3, 4, 5, 6].map((n) => client.worksIn(n, night)));
    assert.deepEqual(
      [again.toSorted(), worked],
      [
        ['propose', 'read'],
        [2, 0, 0, 2, 2],
      ],
    );
  });
}, 120_000);

test('two windows that renew at once a night after a lost answer both go on, though the first has called already', async () => {
  await withMigrated(async (db) => {
    const { client, night } = await afterLostNight(db);
    await client.whole.rotate(digestOf(2), tokensOf(7), night);
    await client.whole.arrived(digestOf(5), night);
    await client.whole.rotate(digestOf(2), tokensOf(9), night + 29);
    const worked = await Promise.all([3, 4, 5, 6, 7, 8, 9, 10].map((n) => client.worksIn(n, night + 29)));
    assert.deepEqual(
      [worked, await client.worksIn(2, night + 29), await client.worksIn(2, night + 30)],
      [[0, 0, 2, 2, 2, 2, 2, 2], 2, 0],
    );
  });
}, 120_000);

test('a refresh token stops half a minute after it was turned over once its new token called or was turned over', async () => {
  await withMigrated(async (db) => {
    const { client } = await inBoth(db);
    await client.whole.rotate(digestOf(2), tokensOf(3), NOW);
    await client.whole.rotate(digestOf(4), tokensOf(5), NOW);
    const before = [await client.worksIn(2, NOW + 29), await client.worksIn(2, NOW + 30)];
    await client.whole.arrived(digestOf(5), NOW + 1);
    const used = await Promise.all([3, 4, 5].map(async (n) => (await client.whole.token(digestOf(n), NOW))?.isUsed));
    assert.deepEqual(
      [before, await client.worksIn(4, NOW + 30), used, await client.whole.rotate(digestOf(2), [], NOW + 30)],
      [[2, 0], 0, [false, true, true], []],
    );
  });
}, 120_000);

test('a workspace added knows of a token what the others do, one turned over a moment ago too', async () => {
  await withMigrated(async (db) => {
    const { client, lumen, asked } = await addingLumen(db);
    await client.whole.rotate(digestOf(2), tokensOf(3), NOW);
    await client.whole.arrived(digestOf(3), NOW + 1);
    await client.whole.move(asked);
    const { rows } = await sql`select kind, renewed_from, used_at is not null as is_used from agent_tokens
      where workspace_id = ${lumen}::uuid order by kind, is_used`.execute(db);
    const from = digestOf(2);
    assert.deepEqual(rows, [
      { kind: 'access', renewed_from: null, is_used: false },
      { kind: 'access', renewed_from: from, is_used: true },
      { kind: 'refresh', renewed_from: from, is_used: false },
      { kind: 'refresh', renewed_from: null, is_used: true },
    ]);
  });
}, 120_000);

test('a renewal asked again is over with what reached nobody in a workspace added since, too', async () => {
  await withMigrated(async (db) => {
    const { client, asked } = await addingLumen(db);
    await client.whole.rotate(digestOf(2), tokensOf(3), NOW);
    await client.whole.move(asked);
    const added = await client.worksIn(3);
    await client.whole.rotate(digestOf(2), tokensOf(5), NOW + 1800);
    const worked = await Promise.all([3, 4, 5, 6].map((n) => client.worksIn(n, NOW + 1800)));
    assert.deepEqual([added, worked], [2, [0, 0, 2, 2]]);
  });
}, 120_000);

test('a client that lost the answer renews in the workspace it was moved to meanwhile, unless the answer was used', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen, person, asked } = await addingLumen(db);
    const [other, night] = [new LetIn(db, 'd'), NOW + 28_800];
    const connection = await other.into([makeCodePlace({ workspace: acme, person })], 11);
    const alone = [{ workspace: lumen, rights: 'read' }] as const;
    await client.whole.rotate(digestOf(2), tokensOf(3), NOW);
    await other.whole.rotate(digestOf(12), tokensOf(13), NOW);
    await other.whole.arrived(digestOf(13), NOW + 1);
    const moves = [
      await client.whole.move({ ...asked, to: alone, at: NOW + 60 }),
      await other.whole.move({ ...asked, connection, to: alone, at: NOW + 60 }),
    ];
    const worked = [await client.worksIn(2, night), await other.worksIn(12, night)];
    await client.whole.rotate(digestOf(2), tokensOf(5), night);
    assert.deepEqual(
      [moves, worked, await client.worksIn(3, night), await client.worksIn(5, night)],
      [[true, true], [1, 0], 0, 1],
    );
  });
}, 120_000);

test('the way back and again keep every token: one turned over renews nothing, one never used goes on', async () => {
  await withMigrated(async (db) => {
    const { client } = await inBoth(db);
    await client.whole.rotate(digestOf(2), tokensOf(3), NOW);
    await rollBackThrough(db, FILE);
    await makeAgain(db, FILE);
    const worked = await Promise.all([1, 2, 3, 4].map((n) => client.worksIn(n)));
    assert.deepEqual([worked, await client.whole.rotate(digestOf(2), tokensOf(5), NOW)], [[2, 0, 2, 2], []]);
  });
}, 120_000);
