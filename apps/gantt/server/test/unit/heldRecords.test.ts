// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a server holds of a workspace's records when several readings of them run at once: each answers with the records
 * it compared, whichever ends first, and what is held of a deleted workspace is let go.
 *
 * @remarks
 * The database is a script that knows the version of each record; what PostgreSQL makes of the digests is in
 * `test/integration/tasksReadOnce.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { KyselyPlugin } from 'kysely';
import { test } from 'vitest';
import { z } from 'zod';
import { forgottenWith, heldStoresOver } from '../../src/infrastructure/database/heldStores.ts';
import { HeldRecords } from '../../src/infrastructure/database/heldRecords.ts';
import { scopeFor, type In } from '../../src/infrastructure/database/queries.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** The one payment these tests read. */
const PAYMENT = 'PAY-1';

/** The texts of a list the database is given; none of another value. */
function textsOf(value: unknown): readonly string[][] {
  const read = z.array(z.string()).safeParse(value);
  return read.success ? [read.data] : [];
}

/** A server that holds payments, over a database that keeps these versions of them. */
function makeServer(versions: Map<string, string>) {
  const { db } = scriptedDatabase((_, values) => {
    const [ids = [], told = []] = values.flatMap(textsOf);
    const held = new Map(ids.map((id, at) => [id, told[at]]));
    const differing = [...new Set([...versions.keys(), ...ids])].filter((id) => versions.get(id) !== held.get(id));
    return differing.map((id) => ({ id, version: versions.get(id) ?? null }));
  });
  const at: In = { db, scope: scopeFor(randomUUID()) };
  /** The rows of these payments as they are when they are asked for. */
  const read = (ids: readonly string[]): Promise<Map<string, string>> =>
    Promise.resolve(new Map(ids.map((id) => [id, versions.get(id) ?? 'gone'])));
  return { records: new HeldRecords<string>({ own: 'payments', owned: [] }), at, read };
}

/** The same database, whose answers come only once this is over. */
function answeringAfter({ db, scope }: In, over: Promise<undefined>): In {
  const waiting: KyselyPlugin = {
    transformQuery: ({ node }) => node,
    transformResult: async ({ result }) => {
      await over;
      return result;
    },
  };
  return { db: db.withPlugin(waiting), scope };
}

test('a reading answers with the record it compared, though an older one ends meanwhile and holds an older record', async () => {
  const versions = new Map([[PAYMENT, 'first']]);
  const { records, at, read } = makeServer(versions);
  const [asked, sent, ended] = [
    Promise.withResolvers<undefined>(),
    Promise.withResolvers<undefined>(),
    Promise.withResolvers<undefined>(),
  ];
  const older = records.now(at, async (ids) => {
    const rows = await read(ids);
    asked.resolve(undefined);
    await sent.promise;
    return rows;
  });
  await asked.promise;
  versions.set(PAYMENT, 'second');
  await records.now(at, read);
  const newer = records.now(answeringAfter(at, ended.promise), read);
  sent.resolve(undefined);
  await older;
  ended.resolve(undefined);
  assert.deepEqual([(await older).get(PAYMENT), (await newer).get(PAYMENT)], ['first', 'second']);
  assert.equal((await records.now(at, read)).get(PAYMENT), 'second');
});

test('a record whose rows are gone is let go, and one whose rows make none is not asked for again', async () => {
  const versions = new Map([
    [PAYMENT, 'first'],
    ['PAY-2', 'first'],
  ]);
  const { records, at } = makeServer(versions);
  const asked: (readonly string[])[] = [];
  const read = (ids: readonly string[]): Promise<Map<string, string>> => {
    asked.push(ids);
    return Promise.resolve(new Map(ids.filter((id) => id !== PAYMENT).map((id) => [id, 'kept'])));
  };
  const both = await records.now(at, read);
  versions.delete('PAY-2');
  const left = await records.now(at, read);
  assert.deepEqual([[...both], [...left], asked], [[['PAY-2', 'kept']], [], [[PAYMENT, 'PAY-2']]]);
});

test('the stores of a workspace are the same for all who ask, until its files are dropped, and the others stay', async () => {
  const { db } = scriptedDatabase(() => []);
  const stores = heldStoresOver(db);
  const [acme, lumen] = [randomUUID(), randomUUID()];
  const [ofAcme, ofLumen] = [stores.of(acme), stores.of(lumen)];
  const again = stores.of(acme);
  const dropped: string[] = [];
  const dropTasks = (id: string): Promise<void> => Promise.resolve(void dropped.push(id));
  await forgottenWith({ dropTasks }, stores).dropTasks(acme);
  assert.deepEqual(
    [again === ofAcme, stores.of(acme) === ofAcme, stores.of(lumen) === ofLumen, dropped],
    [true, false, true, [acme]],
  );
});
