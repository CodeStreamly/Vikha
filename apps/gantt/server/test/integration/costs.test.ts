// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Procurements and referral fees on a real PostgreSQL: kept, changed and removed with their log and payments; a log
 * entry for a procurement that is not there is refused and leaves nothing.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { moneyOf, type CostAction, type LogEntry } from '@vikha/domain';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { logOf } from '../../src/infrastructure/database/ownerStore.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { makeLogEntry, makeStoredFee, makeStoredTool } from '../factories.ts';
import { importedDoc } from '../support.ts';
import { COPY_WORKSPACE, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** A referral fee in euros for two payments, at the NBU's rate. */
const FEE = makeStoredFee({ payments: ['PL-1', 'PL-5'], note: 'by transfer' });

/** A monthly tool of a project, three seats. */
const TOOL = makeStoredTool();

/** The entry of an addition. */
const ADDED = makeLogEntry<CostAction>('cost.add', { at: '2026-12-04T21:50', summary: 's', comment: 'c' });

test('a fee with its payments and log is kept, changed and removed', async () => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(importedDoc(), '2026-12-01T10:00');
    const store = new DbCosts(db, COPY_WORKSPACE);
    assert.deepEqual(await store.keep(FEE, ADDED, 0), { ...FEE, log: [ADDED] });
    assert.deepEqual(await store.keep(TOOL, ADDED, 0), { ...TOOL, log: [ADDED] });
    const edited = await store.keep(
      { ...FEE, payments: ['PL-5'], amount: moneyOf(350, 'EUR') },
      { ...ADDED, action: 'cost.edit' },
      1,
    );
    assert.deepEqual([edited.payments, edited.amount, edited.log.length], [['PL-5'], moneyOf(350, 'EUR'), 2]);
    const log = await store.remove(
      { id: 'CO-002', seen: 1 },
      { ...ADDED, action: 'cost.delete', at: '2026-12-04T22:00' },
    );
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

test('a deleted fee is kept aside with its payments and log, and restored under its id', async () => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(importedDoc(), '2026-12-01T10:00');
    const store = new DbCosts(db, COPY_WORKSPACE);
    await store.keep(FEE, ADDED, 0);
    const deleted = { ...ADDED, action: 'cost.delete', at: '2026-12-04T22:00' } as const;
    await store.remove({ id: 'CO-001', seen: 1 }, deleted);
    assert.deepEqual([await store.all(), await store.get('CO-001')], [[], null]);
    assert.deepEqual(await store.deleted('CO-001'), { ...FEE, log: [ADDED, deleted] });
    const restored = { ...ADDED, action: 'cost.restore', at: '2026-12-04T22:01', comment: '' } as const;
    await assert.rejects(store.restore({ id: 'CO-001', seen: 1 }, restored), /changed since you opened it/);
    assert.deepEqual(await store.restore({ id: 'CO-001', seen: 2 }, restored), {
      ...FEE,
      log: [ADDED, deleted, restored],
    });
    assert.deepEqual([await store.deleted('CO-001'), (await store.all()).map((c) => c.id)], [null, ['CO-001']]);
    await assert.rejects(store.restore({ id: 'CO-001', seen: 3 }, restored), /no deleted procurement CO-001/);
  });
});

test('each project a procurement is kept under is told once, a deleted one’s too, and none for one of no project', async () => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(importedDoc(), '2026-12-01T10:00');
    const store = new DbCosts(db, COPY_WORKSPACE);
    assert.deepEqual(await store.projectIds(), []);
    const tools = [TOOL, { ...TOOL, id: 'CO-003' }, { ...TOOL, id: 'CO-004', project: 'oldgarden' }];
    for (const cost of [FEE, ...tools]) await store.keep(cost, ADDED, 0);
    await store.remove({ id: 'CO-004', seen: 1 }, { ...ADDED, action: 'cost.delete', at: '2026-12-04T22:00' });
    assert.deepEqual(await store.projectIds(), ['alpha', 'oldgarden']);
  });
});

test('the projects procurements are kept under are told of its own workspace alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbCosts(db, scopeFor(acme)), new DbCosts(db, scopeFor(lumen))];
    await ours.keep(TOOL, ADDED, 0);
    await theirs.keep({ ...TOOL, project: 'oldgarden' }, ADDED, 0);
    assert.deepEqual([await ours.projectIds(), await theirs.projectIds()], [['alpha'], ['oldgarden']]);
  });
});

test('the schema refuses a fee paid monthly', async () => {
  await withWorkspace(async (db) => {
    const insert = sql`INSERT INTO costs (id, kind, title, amount, currency, billing, from_day, workspace_id)
      VALUES ('CO-001', 'fee', 'x', 1, 'USD', 'month', '2026-01-01', (SELECT id FROM workspaces))`;
    await assert.rejects(insert.execute(db), /check constraint/);
  });
});

/** The procurements store, also able to log a change of a procurement it never kept. */
class LoggingCosts extends DbCosts {
  /** Log the change of this id alone, in one transaction, and read the procurement back. */
  logAlone(id: string, entry: LogEntry<CostAction>): Promise<unknown> {
    return this.db.transaction().execute((trx) => this.logged(trx, id, entry));
  }
}

test('a change logged for a procurement that is not there is refused and leaves no log', async () => {
  await withWorkspace(async (db) => {
    await assert.rejects(new LoggingCosts(db, COPY_WORKSPACE).logAlone('CO-404', ADDED), /no procurement CO-404/);
    assert.deepEqual(await logOf({ db, scope: COPY_WORKSPACE }, 'cost', ['CO-404']), []);
  });
});
