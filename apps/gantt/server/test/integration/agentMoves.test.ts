// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A live connection of an AI client moved to other workspaces on a real PostgreSQL: added with the tokens it holds, left,
 * given other rights, or not touched when it stood elsewhere; as many queries for one workspace as for twenty.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { PlacesMove } from '../../src/application/accessPorts.ts';
import type { CodePlace } from '../../src/domain/access.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeCodePlace } from '../access.ts';
import { makeAgentClient, makeEmail, makeGrantPerson, makeIssuedCode, makeIssuedToken } from '../factories.ts';
import { queriesOf, twoWorkspaces, withMigrated } from './databases.ts';
import { addingLumen, digestOf, inBoth, LetIn, makeOmar, NOW } from './letIn.ts';

/** A move of the connection by who acts where, from nowhere to nowhere, at the stopped second. */
function makeMove(connection: string, known: PlacesMove['known']): PlacesMove {
  return { connection, known, was: [], to: [], at: NOW };
}

test('AC5: moved, the connection leaves one workspace and has other rights in the other', async () => {
  await withMigrated(async (db) => {
    const { client, asked, lumen } = await inBoth(db);
    const isMoved = await client.whole.move({ ...asked, to: [{ workspace: lumen, rights: 'propose' }] });
    assert.deepEqual([isMoved, await client.stands()], [true, ['Lumen Works propose Dana']]);
  });
});

test('AC5: a workspace is added with the tokens that work still, one left before included', async () => {
  await withMigrated(async (db) => {
    const { client, asked, lumen } = await inBoth(db);
    const alone = [{ workspace: lumen, rights: 'read' }] as const;
    await client.whole.move({ ...asked, to: alone });
    const left = await client.worksIn(1);
    const isMoved = await client.whole.move({ ...asked, was: alone });
    assert.deepEqual(
      [left, isMoved, await client.stands(), await client.worksIn(1), await client.worksIn(2)],
      [1, true, ['Acme propose Dana', 'Lumen Works read Dana'], 2, 2],
    );
  });
});

test('AC7: a workspace added gets neither a token that ran out nor a refresh token whose next one was used', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const client = new LetIn(db);
    const person = makeGrantPerson();
    const connection = await client.into([makeCodePlace({ workspace: acme, person })], 1);
    await client.whole.rotate(digestOf(2), [makeIssuedToken(3, { expiresAt: NOW + 7200 })], NOW);
    await client.whole.arrived(digestOf(3), NOW);
    const known = [acme, lumen].map((workspace) => ({ workspace, person }));
    const was = [{ workspace: acme, rights: 'read' }] as const;
    const to = [...was, { workspace: lumen, rights: 'read' }] as const;
    await client.whole.move({ ...makeMove(connection, known), was, to, at: NOW + 3600 });
    const { rows } = await sql`select digest from agent_tokens where workspace_id = ${lumen}::uuid`.execute(db);
    assert.deepEqual(rows, [{ digest: digestOf(3) }]);
  });
});

test('AC2: a connection that stands elsewhere than the person saw is not moved', async () => {
  await withMigrated(async (db) => {
    const { client, asked, lumen } = await inBoth(db);
    const alone = [{ workspace: lumen, rights: 'read' }] as const;
    const moves = [
      await client.whole.move({ ...asked, was: alone, to: [] }),
      await client.whole.move({ ...asked, was: asked.was.map((one) => ({ ...one, rights: 'read' })), to: [] }),
      await client.whole.move({ ...asked, connection: randomUUID(), was: [], to: alone }),
      await client.whole.move({ ...asked, was: [...asked.was, { workspace: randomUUID(), rights: 'read' }], to: [] }),
    ];
    assert.deepEqual(
      [moves, await client.stands()],
      [
        [false, false, false, false],
        ['Acme propose Dana', 'Lumen Works read Dana'],
      ],
    );
  });
});

test('a grant another person gave stays while its workspace is not asked for, and gives way when it is', async () => {
  await withMigrated(async (db) => {
    const { client, asked, acme, lumen } = await inBoth(db);
    await sql`update agent_grants set person_email = ${makeEmail('omar')}, person_name = 'Omar'
      where workspace_id = ${lumen}::uuid`.execute(db);
    const was = [{ workspace: acme, rights: 'propose' }] as const;
    const read = [{ workspace: acme, rights: 'read' }] as const;
    const isKept = await client.whole.move({ ...asked, was, to: read });
    const beside = await client.stands();
    const isReplaced = await client.whole.move({ ...asked, was: read, to: [{ workspace: lumen, rights: 'propose' }] });
    assert.deepEqual(
      [isKept, beside, isReplaced, await client.stands()],
      [true, ['Acme read Dana', 'Lumen Works read Omar'], true, ['Lumen Works propose Dana']],
    );
  });
});

test('AC5: added where the same client stands by another connection of the person, it stands there once', async () => {
  await withMigrated(async (db) => {
    const { client, lumen, person, asked } = await addingLumen(db);
    await client.into([makeCodePlace({ workspace: lumen, person })], 3);
    const isMoved = await client.whole.move(asked);
    const stood = await client.stands();
    await client.whole.end(asked.connection);
    assert.deepEqual([isMoved, stood, await client.stands()], [true, ['Acme read Dana', 'Lumen Works read Dana'], []]);
  });
});

test('AC5: added where another person let the same client in by a connection of their own, it stands there by both', async () => {
  await withMigrated(async (db) => {
    const { client, lumen, asked } = await addingLumen(db);
    await client.into([makeCodePlace({ workspace: lumen, person: makeOmar() })], 3);
    assert.equal(await client.whole.move(asked), true);
    assert.deepEqual(await client.stands(), ['Acme read Dana', 'Lumen Works read Dana', 'Lumen Works read Omar']);
  });
});

test('AC2: a workspace that is gone is added to no client', async () => {
  await withMigrated(async (db) => {
    const { client, asked } = await inBoth(db);
    const gone = { workspace: randomUUID(), rights: 'read' } as const;
    const isMoved = await client.whole.move({ ...asked, to: [...asked.was, gone] });
    assert.deepEqual([isMoved, await client.stands()], [false, ['Acme propose Dana', 'Lumen Works read Dana']]);
  });
});

test('AC6: a code that waits lets the client into no workspace it was taken out of', async () => {
  await withMigrated(async (db) => {
    const { client, asked, acme, lumen } = await inBoth(db);
    const person = makeGrantPerson();
    const { digest } = await client.asked([acme, lumen].map((workspace) => makeCodePlace({ workspace, person })));
    await client.whole.move({ ...asked, to: asked.was.filter(({ workspace }) => workspace === acme) });
    assert.deepEqual(
      (await client.whole.code(digest))?.places.map(({ workspace }) => workspace),
      [acme],
    );
  });
});

/** This many workspaces more, each as a place to read for Dana. */
async function makePlaces(db: Kysely<Database>, count: number): Promise<CodePlace[]> {
  const { rows } = await sql<{ id: string }>`insert into workspaces (name, address)
    select 'Site', 'site-' || gen_random_uuid() from generate_series(1, ${count}::int) returning id::text`.execute(db);
  return rows.map(({ id }) => makeCodePlace({ workspace: id, person: makeGrantPerson() }));
}

/** How many queries each step of a connection takes in this many workspaces: kept, redeemed, read, found, moved. */
async function counts(db: Kysely<Database>, count: number): Promise<number[]> {
  const counted = (call: (whole: DbAgentConnections) => Promise<unknown>): Promise<number> =>
    queriesOf(db, (counting) => call(new DbAgentConnections(counting)));
  const [places, added] = [await makePlaces(db, count), await makePlaces(db, count)];
  const client = makeAgentClient({ id: randomUUID() });
  const connection = randomUUID();
  const digest = String(count).padStart(64, 'a');
  const known = [...places, ...added].map(({ workspace }) => ({ workspace, person: makeGrantPerson() }));
  const [was, to] = [places, added].map((all) => all.map(({ workspace }) => ({ workspace, rights: 'read' as const })));
  assert.ok(was !== undefined && to !== undefined);
  return [
    await counted((whole) => whole.keepCode(client, makeIssuedCode({ digest, client: client.id, connection, places }))),
    await counted((whole) => whole.redeem(digest, NOW, [makeIssuedToken(count)])),
    await counted((whole) => whole.ofClient(client.id)),
    await counted(async (whole) => whole.beside((await whole.ofClient(client.id)).map((grant) => grant.id))),
    await counted((whole) => whole.letInBy(places.map(({ workspace }) => ({ workspace, email: makeEmail() })))),
    await counted((whole) => whole.move({ ...makeMove(connection, known), was, to })),
  ];
}

test('AC2: letting a client in and moving it take as many queries for one workspace as for twenty', async () => {
  await withMigrated(async (db) => {
    const one = await counts(db, 1);
    assert.deepEqual(
      [one, await counts(db, 20)],
      [
        [2, 9, 1, 2, 1, 10],
        [2, 9, 1, 2, 1, 10],
      ],
    );
  });
});
