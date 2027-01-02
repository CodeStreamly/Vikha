// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each workspace's address on a real PostgreSQL (#385): a copy made before addresses gets one for every workspace, as
 * the server would make it; the database keeps them unique; and a new workspace gets the one asked for or its name's.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { Workspace } from '../../src/domain/workspace.ts';
import { addressChoice, freeAddress } from '../../src/domain/workspaceAddress.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { newerThan, rollBack, runFile, twoWorkspaces, withMigrated } from './databases.ts';
import { whileAcmeIsKept } from './startedBeside.ts';

/** The migration that gives each workspace its address. */
const ADDRESSES = '20261222130833_workspace_addresses.sql';

/** Names a copy may hold, the oldest first, each with the address it gets; letters outside ASCII by their code points. */
const NAMED: readonly (readonly [string, string])[] = [
  ['Acme', 'acme'],
  ['Acme', 'acme-2'],
  ['ACME 2', 'acme-2-2'],
  ['Acme!', 'acme-3'],
  ['\u6f22\u5b57', 'workspace'],
  ['---', 'workspace-2'],
  [' ', 'workspace-3'],
  ['2026', 'workspace-2026'],
  ['Admin', 'admin-2'],
  ['\u041a\u0438\u0457\u0432 \u0456 \u0413\u0430\u0439', 'kyyiv-i-hay'],
  ['\u0421\u0442\u0443\u0434\u0438\u044f \u0429\u0443\u043a\u0430', 'studiya-shchuka'],
  ['\u0141\u00f3d\u017a Cafe\u0301', 'lodz-cafe'],
  ['O\u2019Neil & S\u00f8n', 'oneil-son'],
  ['\u0130stanbul Stra\u00dfe', 'istanbul-strasse'],
  ['a'.repeat(63), 'a'.repeat(63)],
  ['a'.repeat(70), `${'a'.repeat(57)}-2`],
  [`${'b'.repeat(62)} ${'c'.repeat(18)}`, 'b'.repeat(62)],
  [`${'1'.repeat(60)}abc`, `${'1'.repeat(60)}abc`],
  [`${'1'.repeat(60)} abc`, `${'1'.repeat(60)}-ab`],
  [`${'1'.repeat(60)}abc`, `workspace-${'1'.repeat(47)}-2`],
];

/** The addresses the server gives workspaces with these names, one after another. */
function givenByServer(names: readonly string[]): string[] {
  const given = new Set<string>();
  for (const name of names) given.add(freeAddress(addressChoice(name), given));
  return [...given];
}

/** The copy back before addresses, holding workspaces with these names, a day apart. */
async function beforeWith(db: Kysely<Database>, names: readonly string[]): Promise<void> {
  for (const file of newerThan(ADDRESSES.replace('.sql', ''))) await rollBack(db, file);
  await sql`insert into workspaces (name, created_at)
    select name, timestamptz '2026-01-01' + place * interval '1 day'
    from unnest(${[...names]}::text[]) with ordinality as named (name, place)`.execute(db);
}

/** Every workspace's name and address, the oldest first. */
async function addressesIn(db: Kysely<Database>): Promise<string[][]> {
  const rows = await db.selectFrom('workspaces').select(['name', 'address']).orderBy('created_at').execute();
  return rows.map((row) => [row.name, row.address]);
}

test('AC6: every workspace of an upgraded copy gets a valid address of its own from its name, as the server makes it', async () => {
  await withMigrated(async (db) => {
    const names = NAMED.map(([name]) => name);
    await beforeWith(db, names);
    await runFile(db, join(MIGRATIONS, ADDRESSES));
    const kept = await addressesIn(db);
    assert.deepEqual(kept, NAMED);
    assert.deepEqual(
      givenByServer(names),
      kept.map(([, address]) => address),
    );
  });
}, 120_000);

test('AC6: a copy that holds no workspace is upgraded too, and its first one gets an address', async () => {
  await withMigrated(async (db) => {
    await beforeWith(db, []);
    for (const file of [ADDRESSES, ...newerThan(ADDRESSES).reverse()]) await runFile(db, join(MIGRATIONS, file));
    const kept = await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft());
    assert.equal(kept?.address, 'acme');
  });
}, 120_000);

test('the way back keeps every workspace, and the upgrade again makes the addresses from the names once more', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    await store.keepBeside(makeWorkspaceDraft({ name: 'Lumen Works' }), 'our-studio');
    for (const file of newerThan(ADDRESSES.replace('.sql', ''))) await rollBack(db, file);
    await runFile(db, join(MIGRATIONS, ADDRESSES));
    assert.deepEqual(await addressesIn(db), [['Lumen Works', 'lumen-works']]);
  });
}, 120_000);

test('the database refuses a workspace with no address, one another has, and one that may not be an address', async () => {
  await withMigrated(async (db) => {
    await twoWorkspaces(db);
    const keep = (address: string | null) =>
      sql`insert into workspaces (name, address) values ('Studio', ${address})`.execute(db);
    await assert.rejects(keep(null), /null value in column "address"/u);
    await assert.rejects(keep('acme'), /workspaces_address_key/u);
    await assert.rejects(keep('Studio'), /workspaces_address_check/u);
    await assert.rejects(keep('studio-'), /workspaces_address_check/u);
    await assert.rejects(keep('2026'), /workspaces_address_check/u);
    await assert.rejects(keep('a'.repeat(64)), /workspaces_address_check/u);
  });
});

test('AC6: a new workspace is kept at the address given or at one from its name, and read back with it', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const first = await store.keepFirst(makeWorkspaceDraft());
    const made = [
      await store.keepBeside(makeWorkspaceDraft(), null),
      await store.keepBeside(makeWorkspaceDraft(), null),
      await store.keepBeside(makeWorkspaceDraft(), 'our-studio'),
    ];
    const read = await store.byId(made[2]?.id ?? '');
    assert.deepEqual(
      [first?.address, made.map((one) => one.address), read?.address, (await store.first())?.address],
      ['acme', ['acme-2', 'acme-3', 'our-studio'], 'our-studio', 'acme'],
    );
  });
});

test('AC6: an address is free until a workspace has it, and one given that is taken is refused, nothing kept', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const isFreeAtFirst = await store.isAddressFree('acme');
    await store.keepFirst(makeWorkspaceDraft());
    await assert.rejects(store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), 'acme'), {
      name: 'AddressTakenError',
    });
    assert.deepEqual(
      [isFreeAtFirst, await store.isAddressFree('acme'), await store.isAddressFree('acme-2'), await addressesIn(db)],
      [true, false, true, [['Acme', 'acme']]],
    );
  });
});

test('AC6: of two people who take one address at once the second is refused, and one made from a name goes on', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const answered = (keeping: Promise<Workspace>): Promise<string> =>
      keeping.then(
        (kept) => kept.address,
        (error: unknown) => String(error),
      );
    const { done } = await whileAcmeIsKept(db, () =>
      Promise.all([
        answered(store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), 'acme')),
        answered(store.keepBeside(makeWorkspaceDraft(), null)),
      ]),
    );
    assert.deepEqual(await done, ['AddressTakenError: This address is not available: choose another', 'acme-2']);
  });
});
