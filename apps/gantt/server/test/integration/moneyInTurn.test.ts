// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saves of a workspace's money at one moment on a real PostgreSQL: a file of payments in one workspace never holds up
 * another's, and in one workspace the second save starts from what the first kept.
 *
 * @remarks
 * A save is held just before its end, when it has written everything, by the row its workspace's changes are counted in.
 * The order each save takes its locks in: `test/unit/moneyTablesInTurn.test.ts`.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { startingFinance } from '../../src/domain/importing.ts';
import type { StoredFinance } from '../../src/domain/stored.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { importedDoc } from '../support.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';
import { untilWaiting, waitingOnLocks } from './waiting.ts';

/** When the files come. */
const AT = '2026-12-04T10:00';

/** Whose the rate taken is. */
const FROM = { name: 'National Bank of Ukraine', day: '2026-12-03' };

/** The zloty's rate, taken from a source. */
function makeTaken(): StoredFinance {
  return { ...startingFinance(null), rates: { USD: 1, PLN: 0.25 }, rateSources: { PLN: FROM } };
}

/** A save of this store, as another server of the copy makes it. */
type Saving = (store: DbPayments) => Promise<unknown>;

/** A file of payments saved. */
const FILE: Saving = (store) => store.load(importedDoc(), AT);

/**
 * Save this in the workspace, held at its end until `meanwhile` is done; what that answers, wrapped so it is awaited
 * only once the save is kept.
 */
async function beside<T>(
  db: Kysely<Database>,
  [id, save]: readonly [id: string, save: Saving],
  meanwhile: () => Promise<{ readonly done: T }>,
): Promise<{ readonly done: T }> {
  const { saving, answer } = await db.transaction().execute(async (trx) => {
    await sql`INSERT INTO workspace_changes (workspace_id, change_number) VALUES (${id}::uuid, 1)`.execute(trx);
    const started = save(new DbPayments(db, scopeFor(id)));
    await untilWaiting(trx);
    return { answer: await meanwhile(), saving: { started } };
  });
  await saving.started;
  return answer;
}

test('a file of payments is saved while the file of another workspace is not over yet', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbPayments(db, scopeFor(acme)), new DbPayments(db, scopeFor(lumen))];
    const { done } = await beside(db, [acme, FILE], async () => ({ done: await theirs.load(importedDoc(), AT) }));
    assert.deepEqual([(await ours.all()).length, (await theirs.all()).length], [done.length, done.length]);
  });
});

test('a rate taken while the first file is being saved waits for it, and is kept beside the file’s own', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const store = new DbPayments(db, scopeFor(acme));
    const { done } = await beside(db, [acme, FILE], async () => {
      const taking = store.keepRates(makeTaken());
      await waitingOnLocks(db, 2);
      return { done: taking };
    });
    const kept = await done;
    assert.deepEqual([kept.rates, kept.rateSources, kept.since], [{ USD: 1, EUR: 1.2, PLN: 0.25 }, { PLN: FROM }, AT]);
  });
});

test('a first file saved while a rate is being taken waits for it, and keeps the rate beside its own', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const store = new DbPayments(db, scopeFor(acme));
    const { done } = await beside(db, [acme, (other) => other.keepRates(makeTaken())], async () => {
      const loading = FILE(store);
      await waitingOnLocks(db, 2);
      return { done: loading };
    });
    await done;
    const kept = await store.finance();
    assert.deepEqual(
      [kept?.rates, kept?.rateSources, kept?.since],
      [{ USD: 1, EUR: 1.2, PLN: 0.25 }, { PLN: FROM }, AT],
    );
  });
});
