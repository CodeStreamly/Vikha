// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Gantt's database on a real PostgreSQL: the migrations, the payments and the NBU's rates (the settings: `settings.test.ts`).
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'kysely';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import { StoreAwayError } from '../../src/application/ports.ts';
import { connect, migrate, MIGRATIONS, waitFor } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbAgentKeys } from '../../src/infrastructure/database/agentKeys.ts';
import { DbNightLog, DbRates } from '../../src/infrastructure/database/stores.ts';
import { makeKeySet } from '../agentKeys.ts';
import { makeInvoicedReceipt, makeLogEntry, makeReceipt } from '../factories.ts';
import { importedDoc } from '../support.ts';
import { COPY_WORKSPACE, folderWith, withDatabase, withMigrated, withWorkspace } from './databases.ts';

test('migrations apply once, in order', async () => {
  const folder = folderWith({
    '20260102000000_b.sql': 'CREATE TABLE b (x int);',
    '20260101000000_a.sql': 'CREATE TABLE a (x int); CREATE TABLE a2 (x int);',
  });
  await withDatabase(async (url) => {
    const db = connect(url);
    const first = await migrate(db, folder);
    writeFileSync(join(folder, '20260103000000_c.sql'), 'CREATE TABLE c (x int);');
    const second = await migrate(db, folder);
    const third = await migrate(db, folder);
    await db.destroy();
    assert.deepEqual([first, second, third], [['20260101000000_a', '20260102000000_b'], ['20260103000000_c'], []]);
  });
});

test('a failing migration leaves nothing behind', async () => {
  const folder = folderWith({
    '20260101000000_a.sql': 'CREATE TABLE a (x int);',
    '20260102000000_bad.sql': 'CREATE TABLE b (x nosuchtype);',
  });
  await withDatabase(async (url) => {
    const db = connect(url);
    await assert.rejects(migrate(db, folder), /nosuchtype/);
    writeFileSync(join(folder, '20260102000000_bad.sql'), 'CREATE TABLE b (x int);');
    assert.deepEqual(await migrate(db, folder), ['20260101000000_a', '20260102000000_bad']);
    await db.destroy();
  });
});

test('the last night update survives a new connection, and a later one replaces it', async () => {
  await withMigrated(async (db, url) => {
    const log = new DbNightLog(db);
    assert.equal(await log.last(), null);
    await log.keep({ version: '1.5.0', at: '2026-12-17T03:10' });
    await log.keep({ version: '1.6.0', at: '2026-12-18T02:00' });
    const again = connect(url);
    assert.deepEqual(await new DbNightLog(again).last(), { version: '1.6.0', at: '2026-12-18T02:00' });
    await again.destroy();
  });
});

test('the agent key’s digest survives a new connection, and the next one replaces it', async () => {
  await withWorkspace(async (db, url) => {
    const keys = new DbAgentKeys(db, COPY_WORKSPACE);
    const before = await keys.digest();
    await keys.add('a'.repeat(64), makeKeySet());
    await keys.replace('b'.repeat(64), makeKeySet(), (await keys.kept())?.mark ?? '');
    const again = connect(url);
    const after = await new DbAgentKeys(again, COPY_WORKSPACE).digest();
    await again.destroy();
    assert.deepEqual([before, after], [null, 'b'.repeat(64)]);
  });
});

test('the schema refuses an agent key kept as anything but a SHA-256 in hex', async () => {
  await withWorkspace(async (db) => {
    await assert.rejects(new DbAgentKeys(db, COPY_WORKSPACE).add('k3y', makeKeySet()), /agent_key_digest_check/);
  });
});

test('the schema refuses a night update that is no release or no minute', async () => {
  await withMigrated(async (db) => {
    const log = new DbNightLog(db);
    await assert.rejects(log.keep({ version: 'latest', at: '2026-12-17T03:10' }), /night_updates_version_check/);
    await assert.rejects(log.keep({ version: '1.5.0', at: 'tonight' }), /night_updates_started_at_check/);
  });
});

test('payments import once and read back as imported', async () => {
  const doc = importedDoc();
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    assert.deepEqual([await store.finance(), await store.all()], [null, []]);
    const first = await store.load(doc, '2026-12-01T10:00');
    assert.deepEqual(await store.load(doc, '2026-12-02T10:00'), []);
    const ids = doc.payments.map((p) => p.id);
    assert.deepEqual([...first].sort(), [...ids].sort());
    assert.deepEqual(await store.finance(), {
      reporting: 'USD',
      rates: { USD: 1, EUR: 1.2 },
      paidShare: 0.95,
      since: '2026-12-01T10:00',
    });
    const every = new Map((await store.all()).map((p) => [p.id, p]));
    assert.deepEqual([...every.keys()].sort(), [...ids].sort());
    assert.deepEqual(
      await store.get('PL-1'),
      doc.payments.find((p) => p.id === 'PL-1'),
    );
    assert.equal(await store.get('PL-404'), null);
    assert.deepEqual(every.get('PL-2')?.received, [{ date: '2026-11-01', amount: moneyOf(508.33, 'EUR'), rate: null }]);
    assert.deepEqual(every.get('PL-5')?.received, [{ date: '2026-03-20', amount: moneyOf(100, 'USD') }]);
  });
});

test('a payment without a date is kept', async () => {
  const doc = importedDoc();
  const [base] = doc.payments;
  assert.ok(base !== undefined);
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    const undated = { ...base, id: 'PL-9', dueByContract: null };
    assert.deepEqual(await store.load({ ...doc, payments: [undated] }, '2026-12-01T10:00'), ['PL-9']);
    assert.equal((await store.get('PL-9'))?.dueByContract, null);
  });
});

test('monthly fees imported with a milestone are dated by contract', async () => {
  const doc = importedDoc();
  const [base] = doc.payments;
  assert.ok(base !== undefined);
  const monthly = { ...base, id: 'PL-005', title: 'Support month 1 of 12: EUR 1', epic: 'AC-2', received: [] };
  const milestone = { ...base, id: 'PL-004', title: 'Payment 3: stage accepted', epic: 'AC-2', received: [] };
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load({ ...doc, payments: [monthly, milestone] }, '2026-12-01T10:00');
    await sql.raw(readFileSync(join(MIGRATIONS, '20261208143536_monthly_fee_by_contract.sql'), 'utf8')).execute(db);
    assert.deepEqual([(await store.get('PL-005'))?.epic, (await store.get('PL-004'))?.epic], [null, 'AC-2']);
  });
});

test('receipts are replaced and logged in one go', async () => {
  const entry = makeLogEntry('receipt.add', { comment: 'ok' });
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    const received = [makeReceipt(), makeInvoicedReceipt()];
    const saved = await store.keepReceipts({ id: 'PL-1', seen: 0 }, received, entry);
    assert.deepEqual([saved.received, saved.log], [received, [entry]]);
    await assert.rejects(
      store.keepReceipts({ id: 'PL-404', seen: 0 }, [], { ...entry, action: 'receipt.delete' }),
      /no payment PL-404/,
    );
  });
});

test('a deleted receipt is kept on its step and read back for «Undo», which needs no comment', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    const gone = makeInvoicedReceipt();
    const both = [makeReceipt(), gone];
    await store.keepReceipts({ id: 'PL-1', seen: 0 }, both, makeLogEntry('receipt.add', { comment: 'ok' }));
    const deleted = makeLogEntry('receipt.delete', { at: '2026-12-03T14:06', comment: 'twice' });
    const receipt = { before: gone, after: null };
    await store.keepReceipts({ id: 'PL-1', seen: 1 }, [makeReceipt()], { ...deleted, receipt });
    const back = await store.keepReceipts(
      { id: 'PL-1', seen: 2 },
      both,
      makeLogEntry('receipt.restore', { at: '2026-12-03T14:07' }),
    );
    assert.deepEqual(back.received, both);
    assert.deepEqual(
      back.log.map((e) => [e.action, e.comment, e.receipt]),
      [
        ['receipt.add', 'ok', undefined],
        ['receipt.delete', 'twice', receipt],
        ['receipt.restore', '', undefined],
      ],
    );
  });
});

test('only a restore may come without a comment', async () => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(importedDoc(), '2026-12-01T10:00');
    const insert = sql`INSERT INTO payment_log (payment_id, at, by_person, action, summary, comment, workspace_id)
      VALUES ('PL-1', '2026-12-03T14:05', 'dev-1', 'receipt.add', 's', '', (SELECT id FROM workspaces))`;
    await assert.rejects(insert.execute(db), /check constraint/);
  });
});

test('NBU rates are kept once', async () => {
  await withMigrated(async (db) => {
    const rates = new DbRates(db);
    assert.equal(await rates.get('2026-12-01', 'EUR'), null);
    await rates.put('2026-12-01', 'EUR', 48.3);
    await rates.put('2026-12-01', 'EUR', 99);
    assert.equal(await rates.get('2026-12-01', 'EUR'), 48.3);
  });
});

test('referral rows taken as receivables are removed with their receipts', async () => {
  const doc = importedDoc();
  const [first, second] = doc.payments;
  assert.ok(first !== undefined && second !== undefined);
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(
      { ...doc, payments: [{ ...first, id: 'PL-045', label: 'Referrals, fees' }, second] },
      '2026-12-01T10:00',
    );
    await sql
      .raw(readFileSync(join(MIGRATIONS, '20261208143538_referrals_are_not_receivables.sql'), 'utf8'))
      .execute(db);
    assert.deepEqual([await store.get('PL-045'), (await store.get(second.id))?.id], [null, second.id]);
  });
});

test('a database that never answers is given up on after trying once a second', async () => {
  const db = connect('postgresql://nobody@127.0.0.1:1/none');
  const started = Date.now();
  await assert.rejects(waitFor(db, 2));
  assert.ok(Date.now() - started >= 1000);
  await db.destroy();
});

test('a database that answers is waited for no longer', async () => {
  await withMigrated(async (db) => {
    await assert.doesNotReject(waitFor(db, 1));
  });
});

test('a connection the database drops is said, and the next query opens a new one', async () => {
  await withDatabase(async (url) => {
    const lost: Error[] = [];
    const dropped = Promise.withResolvers<null>();
    const db = connect(url, null, (error) => {
      lost.push(error);
      dropped.resolve(null);
    });
    await sql`SELECT 1`.execute(db);
    const killer = connect(url);
    const others = sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = current_database() AND usename = current_user AND pid <> pg_backend_pid()`;
    await others.execute(killer);
    await killer.destroy();
    await dropped.promise;
    const answered = await sql<{ one: number }>`SELECT 1 AS one`.execute(db);
    await db.destroy();
    assert.equal(lost.length, 1);
    assert.deepEqual(answered.rows, [{ one: 1 }]);
  });
});

test('a database that closes the connection a query runs on is told as away, and the next query is answered', async () => {
  await withDatabase(async (url) => {
    const db = connect(url, null, () => undefined);
    await assert.rejects(sql`SELECT pg_terminate_backend(pg_backend_pid())`.execute(db), StoreAwayError);
    const answered = await sql<{ one: number }>`SELECT 1 AS one`.execute(db);
    await db.destroy();
    assert.deepEqual(answered.rows, [{ one: 1 }]);
  });
});

test('a connection the database drops between the queries of a transaction is said, and the transaction fails', async () => {
  await withDatabase(async (url) => {
    const dropped = Promise.withResolvers<string>();
    const db = connect(url, null, (error) => {
      dropped.resolve(error.message);
    });
    const killer = connect(url);
    const cut = db.transaction().execute(async (trx) => {
      const { rows } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(trx);
      await sql`SELECT pg_terminate_backend(${rows[0]?.pid})`.execute(killer);
      await dropped.promise;
      await sql`SELECT 1`.execute(trx);
    });
    await assert.rejects(cut, StoreAwayError);
    await killer.destroy();
    await db.destroy();
    assert.equal(await dropped.promise, 'terminating connection due to administrator command');
  });
});
