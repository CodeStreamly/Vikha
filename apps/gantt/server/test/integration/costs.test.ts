// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Procurements and referral fees on a real PostgreSQL: kept, changed and removed with their log and payments.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { moneyOf, type CostAction, type LogEntry } from '@vikha/domain';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import type { StoredCost } from '../../src/domain/stored.ts';
import { importedDoc } from '../support.ts';
import { withMigrated } from './databases.ts';

/** A referral fee in euros for two payments, at the NBU's rate. */
const FEE: StoredCost = {
  id: 'CO-001',
  kind: 'fee',
  title: 'Referral fee',
  vendor: 'Partner Studio',
  project: null,
  payments: ['PL-1', 'PL-5'],
  amount: moneyOf(300, 'EUR'),
  billing: 'once',
  from: '2026-02-01',
  to: null,
  seats: null,
  owner: 'dev-1',
  note: 'by transfer',
  log: [],
  rate: 1.08,
  rateSource: 'nbu',
};

/** A monthly tool of a project, three seats. */
const TOOL: StoredCost = {
  id: 'CO-002',
  kind: 'tool',
  title: 'Team plan',
  vendor: 'Acme Tools',
  project: 'alpha',
  amount: moneyOf(30, 'USD'),
  billing: 'month',
  from: '2026-01-01',
  to: '2026-12-31',
  seats: 3,
  owner: null,
  note: '',
  log: [],
};

/** The entry of an addition. */
const ADDED: LogEntry<CostAction> = {
  at: '2026-12-04T21:50',
  by: 'dev-1',
  action: 'cost.add',
  summary: 's',
  comment: 'c',
};

test('a fee with its payments and log is kept, changed and removed', async () => {
  await withMigrated(async (db) => {
    await new DbPayments(db).load(importedDoc(), '2026-12-01T10:00');
    const store = new DbCosts(db);
    assert.deepEqual(await store.keep(FEE, ADDED), { ...FEE, log: [ADDED] });
    assert.deepEqual(await store.keep(TOOL, ADDED), { ...TOOL, log: [ADDED] });
    const edited = await store.keep(
      { ...FEE, payments: ['PL-5'], amount: moneyOf(350, 'EUR') },
      { ...ADDED, action: 'cost.edit' },
    );
    assert.deepEqual([edited.payments, edited.amount, edited.log.length], [['PL-5'], moneyOf(350, 'EUR'), 2]);
    const log = await store.remove('CO-002', { ...ADDED, action: 'cost.delete', at: '2026-12-04T22:00' });
    assert.deepEqual(
      log.map((e) => e.action),
      ['cost.add', 'cost.delete'],
    );
    const every = await store.all();
    assert.deepEqual(
      [every.map((c) => c.id), await store.ids(), await store.get('CO-404')],
      [['CO-001'], ['CO-001', 'CO-002'], null],
    );
    assert.equal(every[0]?.rateSource, 'nbu');
  });
});

test('the schema refuses a fee paid monthly', async () => {
  await withMigrated(async (db) => {
    const insert = sql`INSERT INTO costs (id, kind, title, amount, currency, billing, from_day)
      VALUES ('CO-001', 'fee', 'x', 1, 'USD', 'month', '2026-01-01')`;
    await assert.rejects(insert.execute(db), /check constraint/);
  });
});
