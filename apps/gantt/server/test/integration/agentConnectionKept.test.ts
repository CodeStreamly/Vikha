// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a real PostgreSQL keeps of an AI client's connection, read back: the client in each workspace it was let into, when
 * and by which code, its rights in each, and nothing of what is over.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { test } from 'vitest';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { makeCodePlace } from '../access.ts';
import { withMigrated } from './databases.ts';
import { addingLumen, dana, digestOf, inBoth, makeOmar, NOW, tokensOf, type LetIn } from './letIn.ts';

/** The name and the redirect URIs each workspace keeps of the client. */
async function keptOf({ db, client }: LetIn): Promise<unknown> {
  const { rows } = await sql`select w.name as workspace, c.name, c.redirect_uris as "redirectUris"
    from agent_clients c join workspaces w on w.id = c.workspace_id
    where c.id = ${client.id}::uuid order by w.name`.execute(db);
  return rows;
}

test('AC5: a workspace let into later keeps the client as it registered, by a code and by a move alike', async () => {
  await withMigrated(async (db) => {
    const { client, asked } = await addingLumen(db);
    await client.whole.move({ ...asked, at: NOW + 600 });
    const { name, redirectUris } = client.client;
    assert.deepEqual(await keptOf(client), [
      { workspace: 'Acme', name, redirectUris },
      { workspace: 'Lumen Works', name, redirectUris },
    ]);
    assert.deepEqual(
      (await client.grants()).map(({ connectedAt }) => connectedAt),
      [NOW, NOW + 600],
    );
  });
});

test('AC2: moved with other rights in each workspace, the client has in each the ones asked for there', async () => {
  await withMigrated(async (db) => {
    const { client, asked, acme, lumen } = await inBoth(db);
    const to = [
      { workspace: acme, rights: 'read' },
      { workspace: lumen, rights: 'propose' },
    ] as const;
    await client.whole.move({ ...asked, to });
    assert.deepEqual(await client.stands(), ['Acme read Dana', 'Lumen Works propose Dana']);
  });
});

test('AC5: on a copy without sign-in, let in anew the client stands once', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    await client.into([makeCodePlace({ workspace: acme })], 3);
    await client.into([makeCodePlace({ workspace: acme, rights: 'propose' })], 5);
    assert.deepEqual(await client.stands(), ['Acme propose Dana', 'Acme propose', 'Lumen Works read Dana']);
  });
});

test('a code that takes the client out of a workspace too is exchanged once, each grant kept with its own row', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    const { digest } = await client.asked([{ ...dana(acme), rights: null }, dana(lumen)]);
    const given = [
      await client.whole.redeem(digest, NOW, tokensOf(3)),
      await client.whole.redeem(digest, NOW, tokensOf(5)),
    ];
    const { rows } = await sql`select c.is_leaving, g.workspace_id = c.workspace_id as is_own
      from agent_codes c left join agent_grants g on g.id = c.agent_grant_id
      where c.digest = ${digest} order by c.is_leaving`.execute(db);
    assert.deepEqual(
      [given, (await client.whole.code(digest))?.isUsed, rows],
      [
        [['read'], []],
        true,
        [
          { is_leaving: false, is_own: true },
          { is_leaving: true, is_own: null },
        ],
      ],
    );
  });
});

test('what is over is read no more: a refresh token turned, and every grant of a client disconnected', async () => {
  await withMigrated(async (db) => {
    const { client, connection } = await inBoth(db);
    await client.whole.rotate(digestOf(2), tokensOf(3), NOW);
    await client.whole.arrived(digestOf(3), NOW + 1);
    const turned = await client.worksIn(2, NOW + 30);
    const grants = (await client.grants()).map(({ id }) => id);
    await client.whole.disconnect(connection);
    assert.deepEqual([turned, await client.grants(), await client.whole.beside(grants)], [0, [], []]);
  });
});

test('a call is marked on the grant it was made by, not on another person’s in the same workspace', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    await client.into([makeCodePlace({ workspace: acme, person: makeOmar() })], 3);
    const omars = (await client.grants()).find(({ person }) => person?.name === 'Omar');
    assert.ok(omars);
    await client.whole.used(omars, NOW + 60);
    const listed = await new DbAgentAccess(db, scopeFor(acme)).connections();
    assert.deepEqual(
      new Map(listed.map(({ person, lastUsedAt }) => [person?.name, lastUsedAt])),
      new Map([
        ['Dana', null],
        ['Omar', NOW + 60],
      ]),
    );
  });
});

test('a client nobody registered, and an id that is no client’s at all, are none', async () => {
  await withMigrated(async (db) => {
    const { client } = await inBoth(db);
    assert.deepEqual([await client.whole.client('client-1'), await client.whole.client(randomUUID())], [null, null]);
  });
});

test('a refresh token nobody was given is turned into none, and nothing is kept in its place', async () => {
  await withMigrated(async (db) => {
    const { client } = await inBoth(db);
    const turned = await client.whole.rotate(digestOf(8), tokensOf(9), NOW);
    assert.deepEqual([turned, await client.worksIn(9, NOW), await client.worksIn(2, NOW)], [[], null, 2]);
  });
});
