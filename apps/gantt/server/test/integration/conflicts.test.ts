// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two saves of the same record from the same old version, on a real PostgreSQL: the first is kept, the second is
 * refused naming what changed, even when both arrive at once; the settings' version survives its migration.
 */
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { CostAction, LogEntry } from '@vikha/domain';
import type { StoredCost } from '../../src/domain/stored.ts';
import { connect, migrate, MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbSettings } from '../../src/infrastructure/database/stores.ts';
import { makeLogEntry, makeReceipt, makeStoredTool } from '../factories.ts';
import { importedDoc } from '../support.ts';
import { COPY_WORKSPACE, startedBeside, withDatabase, withWorkspace } from './databases.ts';

/** The migration that gives the settings a version. */
const SETTINGS_VERSION = '20261217111157_settings_version.sql';

/** What each of two saves settled to: kept, or the refusal's message. */
function settled(saves: Promise<unknown>[]): Promise<string[]> {
  return Promise.all(
    saves.map((save) =>
      save.then(
        () => 'kept',
        (error: unknown) => String(error),
      ),
    ),
  );
}

test('a second save of a payment from the same old version is refused naming the first, which is kept', async () => {
  const first = makeLogEntry('receipt.add', { comment: 'bank', by: 'dev-1', summary: 'Received 1,000 €' });
  const second = makeLogEntry('receipt.add', { comment: 'bank', by: 'pm-1', summary: 'Received 900 €' });
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    await store.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], first);
    await assert.rejects(store.keepReceipts({ id: 'PL-1', seen: 0 }, [], second), {
      name: 'ConflictError',
      message: /changed since you opened it: 2026-12-03T14:05 dev-1 - Received 1,000 €/u,
    });
    const kept = await store.get('PL-1');
    assert.deepEqual([kept?.received, kept?.log], [[makeReceipt()], [first]]);
  });
});

test('two saves of a payment from the same version at once: exactly one is kept', async () => {
  const entry = makeLogEntry('receipt.add', { comment: 'bank' });
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(importedDoc(), '2026-12-01T10:00');
    const saves = [0, 1].map(() => store.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], entry));
    const outcomes = await settled(saves);
    assert.deepEqual([outcomes.filter((o) => o === 'kept').length, (await store.get('PL-1'))?.log.length], [1, 1]);
  });
});

/** A tool added and kept on a migrated database, its store, and an edit by pm-1, handed to `body`. */
function withTool(
  body: (db: Kysely<Database>, store: DbCosts, tool: StoredCost, edited: LogEntry<CostAction>) => Promise<void>,
): Promise<void> {
  const edited = makeLogEntry<CostAction>('cost.edit', { comment: 'bank', by: 'pm-1', summary: 'three seats' });
  return withWorkspace(async (db) => {
    const store = new DbCosts(db, COPY_WORKSPACE);
    const tool = makeStoredTool();
    await store.keep(tool, makeLogEntry<CostAction>('cost.add', { comment: 'bank', summary: 'added the tool' }), 0);
    await body(db, store, tool, edited);
  });
}

test('a procurement edited or deleted on an old version is refused, and a new one on an id already used', async () => {
  await withTool(async (_db, store, tool, edited) => {
    await store.keep({ ...tool, seats: 3 }, edited, 1);
    const stale = await settled([
      store.keep({ ...tool, seats: 5 }, edited, 1),
      store.remove({ id: tool.id ?? '', seen: 1 }, { ...edited, action: 'cost.delete' }),
      store.keep(tool, { ...edited, action: 'cost.add' }, 0),
    ]);
    assert.deepEqual(
      [
        stale.map((s) => s.startsWith('ConflictError: This procurement changed')),
        (await store.get(tool.id ?? ''))?.seats,
      ],
      [[true, true, true], 3],
    );
  });
});

/** Wait until `count` statements of this database wait on a lock, asking again after each answer. */
async function waitingOnLocks(db: Kysely<Database>, count: number): Promise<void> {
  const asked = sql<{ waiting: number }>`SELECT count(*)::int AS waiting FROM pg_locks l
    JOIN pg_stat_activity a USING (pid) WHERE NOT l.granted AND a.datname = current_database()`;
  for (let tries = 0; tries < 10_000; tries += 1) {
    const { rows } = await asked.execute(db);
    if ((rows[0]?.waiting ?? 0) >= count) return;
  }
  throw new Error(`fewer than ${String(count)} statements ever waited on a lock`);
}

test('two edits of a procurement from the same version, both past their read before either writes: one is kept', async () => {
  await withTool(async (db, store, tool, edited) => {
    const outcomes = await db.transaction().execute(async (trx) => {
      await sql`LOCK TABLE cost_log IN EXCLUSIVE MODE`.execute(trx);
      const both = settled([1, 2].map((seats) => store.keep({ ...tool, seats }, edited, 1)));
      await waitingOnLocks(db, 2);
      return { both };
    });
    assert.deepEqual(
      [(await outcomes.both).filter((o) => o === 'kept').length, (await store.get(tool.id ?? ''))?.log.length],
      [1, 2],
    );
  });
});

test('a save of a procurement or a payment waits for one a server of 0.24.1 makes at once, by the lock that one takes', async () => {
  const entry = makeLogEntry('receipt.add', { comment: 'bank' });
  await withTool(async (db, store, tool, edited) => {
    const payments = new DbPayments(db, COPY_WORKSPACE);
    await payments.load(importedDoc(), '2026-12-01T10:00');
    const waits = async (kind: string, id: string, save: () => Promise<unknown>): Promise<boolean> => {
      const held = sql`SELECT pg_advisory_xact_lock(hashtext(${kind}), hashtext(${id}))`;
      const { done, hasWaited } = await startedBeside(db, (trx) => held.execute(trx), save);
      await done;
      return hasWaited;
    };
    const paid = (): Promise<unknown> => payments.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], entry);
    assert.deepEqual(
      [
        await waits('cost', tool.id ?? '', () => store.keep({ ...tool, seats: 3 }, edited, 1)),
        await waits('payment', 'PL-1', paid),
      ],
      [true, true],
    );
  });
});

test('settings saved over an old version are refused naming what differs; the version goes up by one a save', async () => {
  await withWorkspace(async (db) => {
    const store = new DbSettings(db, COPY_WORKSPACE);
    const first = await store.keep('{"blockedLimit": 3}', null);
    const second = await store.keep('{"blockedLimit": 5}', 1);
    await assert.rejects(store.keep('{"blockedLimit": 3, "horizonWeeks": 8}', 1), {
      name: 'ConflictError',
      message: /these differ now: blockedLimit, horizonWeeks\./u,
    });
    assert.deepEqual(
      [first, second, await store.read()],
      [
        { settings: { blockedLimit: 3 }, version: 1 },
        { settings: { blockedLimit: 5 }, version: 2 },
        { settings: { blockedLimit: 5 }, version: 2 },
      ],
    );
  });
});

test('two first saves of the settings at once: exactly one is kept', async () => {
  await withWorkspace(async (db) => {
    const store = new DbSettings(db, COPY_WORKSPACE);
    const outcomes = await settled([store.keep('{"blockedLimit": 3}', null), store.keep('{"blockedLimit": 4}', null)]);
    assert.deepEqual([outcomes.filter((o) => o === 'kept').length, (await store.read())?.version], [1, 1]);
  });
});

test('settings saved before their version existed are read at version 1', async () => {
  const before = mkdtempSync(join(tmpdir(), 'vikha-migrations-'));
  cpSync(MIGRATIONS, before, { recursive: true, filter: (path) => !path.endsWith(SETTINGS_VERSION) });
  try {
    await withDatabase(async (url) => {
      const db = connect(url);
      await migrate(db, before);
      await sql`with acme as (insert into workspaces (name, address) values ('Acme', 'acme') returning id)
        insert into settings (id, value, workspace_id) select 1, '{"blockedLimit": 7}', id from acme`.execute(db);
      const applied = await migrate(db);
      const kept = await new DbSettings(db, COPY_WORKSPACE).read();
      await db.destroy();
      assert.deepEqual(
        [applied, kept],
        [[SETTINGS_VERSION.replace('.sql', '')], { settings: { blockedLimit: 7 }, version: 1 }],
      );
    });
  } finally {
    rmSync(before, { recursive: true, force: true });
  }
});
