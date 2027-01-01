// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's money settings in the database: what stays of them when the example they came with is deleted, and when
 * the first payments file brings its own (#791).
 *
 * @remarks
 * What PostgreSQL makes of the statements: `test/integration/ratesKept.test.ts` and `test/integration/exampleRows.test.ts`.
 */
import assert from 'node:assert/strict';
import { sql, type UnknownRow } from 'kysely';
import { test } from 'vitest';
import { deleteExample } from '../../src/infrastructure/database/exampleRows.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { importedDoc } from '../support.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** Whose the zloty's rate is. */
const FROM = { name: 'National Bank of Ukraine', day: '2026-12-03' };

/** A workspace of the tests. */
const ACME = sql<string>`${'acme'}`;

/** The row of a workspace that began from the example, a zloty's rate taken since, with these currencies its costs are in. */
function makeFinanceRow(used: readonly string[] = []): UnknownRow {
  return {
    ...{ reporting: 'USD', paid_share: '0.9', since: '2026-12-01T10:00', used },
    ...{ rates: { USD: 1, EUR: 1.08, PLN: 0.25 }, rate_sources: { PLN: FROM } },
  };
}

/** The database a script answers for. */
type Scripted = ReturnType<typeof scriptedDatabase>['db'];

/** The values of each statement that writes the settings, once `change` ran where these are kept (null: none are). */
async function settingsWritten(
  kept: UnknownRow | null,
  change: (db: Scripted) => Promise<unknown>,
): Promise<unknown[]> {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('AS statuses')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    if (text.includes('FROM workspaces')) return [{ id: 'acme' }];
    return kept !== null && text.includes('"finance"') ? [kept] : [];
  });
  await change(db);
  return asked.filter(({ text }) => text.startsWith('insert into "finance"')).map(({ values }) => values);
}

/** Delete an example that brought no payment and no member. */
function clear(db: Scripted): Promise<void> {
  return deleteExample({ db, scope: ACME }, { payments: [], members: [], recorded: { by: 'pm-1', reason: 'Set up' } });
}

test('AC2: the example deleted, the rate taken for a cost that stays is kept as it was, and the others go', async () => {
  assert.deepEqual(await settingsWritten(makeFinanceRow(['PLN', 'EUR']), clear), [
    [1, 'acme', 'USD', 0.95, null, '{"USD":1,"PLN":0.25}', JSON.stringify({ PLN: FROM })],
  ]);
});

test('the example deleted, no settings are kept where no cost is in a currency taken, or a payment stays', async () => {
  const written = [await settingsWritten(makeFinanceRow(['EUR', 'USD']), clear), await settingsWritten(null, clear)];
  assert.deepEqual(written, [[], []]);
});

test('AC3: the first payments file keeps of the rates there only those taken from a source', async () => {
  const [written] = await settingsWritten(makeFinanceRow(), (db) =>
    new DbPayments(db, ACME).load({ ...importedDoc(), rates: { USD: 1 }, payments: [] }, '2026-12-04T10:00'),
  );
  assert.deepEqual(written, [
    ...[1, 'acme', 'USD', 0.95, '2026-12-04T10:00'],
    ...['{"PLN":0.25,"USD":1}', JSON.stringify({ PLN: FROM })],
  ]);
});
