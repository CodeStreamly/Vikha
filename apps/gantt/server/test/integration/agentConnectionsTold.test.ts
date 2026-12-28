// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom a write of an AI client's connection tells, on a real PostgreSQL: the open pages of each workspace it changed,
 * once, and of no other.
 *
 * @remarks
 * A third workspace is told after each write: PostgreSQL hands notifications over in the order they were committed, so
 * once that one is heard, the write's own have been.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { DbChanges, listenerAt, tellChanged } from '../../src/infrastructure/database/changes.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeIssuedToken } from '../factories.ts';
import { withMigrated } from './databases.ts';
import { dana, digestOf, inBoth, NOW } from './letIn.ts';

/** The workspaces the write tells, by name, in the order of the names. */
async function toldBy(db: Kysely<Database>, changes: DbChanges, write: () => Promise<unknown>): Promise<string[]> {
  const { rows } = await sql<{ id: string; name: string }>`select id::text, name from workspaces`.execute(db);
  const told: string[] = [];
  const leaves = rows.map(({ id, name }) => changes.hear(id, () => told.push(name)));
  const end = rows.find(({ name }) => name === 'Omega')?.id ?? '';
  const isOver = new Promise<void>((resolve) => {
    leaves.push(changes.hear(end, resolve));
  });
  await write();
  await tellChanged({ db, scope: scopeFor(end) });
  await isOver;
  for (const leave of leaves) leave();
  return told.filter((name) => name !== 'Omega').toSorted();
}

test('AC6: moving, letting in and ending tell each workspace they change and no other; a turned token tells none', async () => {
  await withMigrated(async (db, url) => {
    const { client, connection, asked, acme, lumen } = await inBoth(db);
    await sql`insert into workspaces (name, address) values ('Omega', 'omega')`.execute(db);
    const changes = new DbChanges(() => listenerAt(url, null));
    await changes.open();
    const raised = asked.was.map((place) => ({ ...place, rights: 'propose' as const }));
    const alone = [{ workspace: acme, rights: 'propose' }] as const;
    const told = [
      await toldBy(db, changes, () => client.whole.rotate(digestOf(2), [makeIssuedToken(5)], NOW)),
      await toldBy(db, changes, () => client.whole.move({ ...asked, to: raised })),
      await toldBy(db, changes, () => client.whole.move({ ...asked, was: raised, to: alone })),
      await toldBy(db, changes, () => client.whole.move({ ...asked, was: alone, to: raised })),
      await toldBy(db, changes, () => client.whole.end(connection)),
      await toldBy(db, changes, () =>
        client.into(
          [acme, lumen].map((workspace) => ({ workspace, rights: 'read', person: null })),
          7,
        ),
      ),
    ];
    await changes.close();
    const both = ['Acme', 'Lumen Works'];
    assert.deepEqual(told, [[], ['Lumen Works'], ['Lumen Works'], ['Lumen Works'], both, both]);
  });
});

test('AC6: a workspace the client leaves by a code is told of it, and of nothing that ends elsewhere later', async () => {
  await withMigrated(async (db, url) => {
    const { client, acme, lumen } = await inBoth(db);
    await sql`insert into workspaces (name, address) values ('Omega', 'omega')`.execute(db);
    const changes = new DbChanges(() => listenerAt(url, null));
    await changes.open();
    const left = await toldBy(db, changes, () => client.into([{ ...dana(acme), rights: null }, dana(lumen)], 3));
    const [grant] = await client.grants();
    const ended = await toldBy(db, changes, () => client.whole.end(grant?.connection ?? ''));
    await changes.close();
    assert.deepEqual([left, ended], [['Acme', 'Lumen Works'], ['Lumen Works']]);
  });
});

test('AC6: a workspace taken out of a connection before is not told when the rest ends', async () => {
  await withMigrated(async (db, url) => {
    const { client, connection, asked, acme } = await inBoth(db);
    await sql`insert into workspaces (name, address) values ('Omega', 'omega')`.execute(db);
    const changes = new DbChanges(() => listenerAt(url, null));
    await changes.open();
    const alone = [{ workspace: acme, rights: 'propose' }] as const;
    const left = await toldBy(db, changes, () => client.whole.move({ ...asked, to: alone }));
    const ended = await toldBy(db, changes, () => client.whole.end(connection));
    await changes.close();
    assert.deepEqual([left, ended], [['Lumen Works'], ['Acme']]);
  });
});
