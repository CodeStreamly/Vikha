// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every store reads and writes inside its workspace (#244), on a real PostgreSQL as the app's role: two workspaces in
 * one database, and nothing one keeps is read, changed or overwritten through the other's stores.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { CostAction } from '@vikha/domain';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { COPY_WORKSPACE, scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { workspaceStores } from '../../src/infrastructure/database/stores.ts';
import { makeLogEntry, makeReceipt, makeRegistration, makeStoredTool } from '../factories.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { makeKey } from '../workspaces.ts';
import { withMigrated } from './databases.ts';

/** The agent key's digest: a SHA-256 in hex. */
const DIGEST = 'b'.repeat(64);

/** The entry of a procurement's addition. */
const ADDED = makeLogEntry<CostAction>('cost.add', { at: '2026-12-04T21:50', summary: 's', comment: 'c' });

/** Two workspaces in the database, Acme's then Lumen Works', by id. */
async function twoWorkspaces(db: Kysely<Database>): Promise<[string, string]> {
  const { rows } = await sql<{ id: string }>`insert into workspaces (name, created_at)
    values ('Acme', '2026-12-01'), ('Lumen Works', '2026-12-02') returning id::text`.execute(db);
  const [acme, lumen] = rows.map((row) => row.id);
  assert.ok(acme !== undefined && lumen !== undefined);
  return [acme, lumen];
}

test("one workspace's payments and planning rates are not read or changed through another's store", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbPayments(db, scopeFor(acme)), new DbPayments(db, scopeFor(lumen))];
    await ours.load(importedDoc(), '2026-12-01T10:00');
    assert.deepEqual([await theirs.all(), await theirs.get('PL-1'), await theirs.finance()], [[], null, null]);
    const step = makeLogEntry('receipt.add', { comment: 'ok' });
    await assert.rejects(theirs.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], step), /no payment PL-1/);
    assert.deepEqual(await theirs.removed('PL-1'), []);
    assert.deepEqual((await ours.get('PL-1'))?.received, storedPayment('PL-1').received);
  });
});

test("one workspace's procurement is not read, deleted or overwritten through another's store", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbCosts(db, scopeFor(acme)), new DbCosts(db, scopeFor(lumen))];
    const tool = makeStoredTool({ id: 'CO-002' });
    await ours.keep(tool, ADDED, 0);
    assert.deepEqual([await theirs.all(), await theirs.get('CO-002')], [[], null]);
    await assert.rejects(
      theirs.keep({ ...tool, title: 'Taken over' }, ADDED, 0),
      /procurement CO-002 is another workspace's/,
    );
    const deleting = theirs.remove({ id: 'CO-002', seen: 0 }, { ...ADDED, action: 'cost.delete' });
    await assert.rejects(deleting, /no procurement CO-002/);
    assert.deepEqual(await ours.all(), [{ ...tool, log: [ADDED] }]);
  });
});

test("one workspace's settings, agent key and agents are not read through another's stores", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [workspaceStores(db, scopeFor(acme)), workspaceStores(db, scopeFor(lumen))];
    await ours.settings.keep('{"currency":"EUR"}', null);
    await ours.agentKeys.keep(DIGEST);
    const client = { id: randomUUID(), ...makeRegistration() };
    await ours.access.addClient(client);
    const seen = [await theirs.settings.read(), await theirs.agentKeys.digest(), await theirs.access.client(client.id)];
    assert.deepEqual(seen, [null, null, null]);
    assert.deepEqual([await ours.agentKeys.digest(), (await ours.access.client(client.id))?.id], [DIGEST, client.id]);
  });
});

/** How many payments, receipts, procurements, settings, log entries and AI clients the workspace holds, as one text. */
async function held(db: Kysely<Database>, id: string): Promise<string> {
  const { rows } = await sql<{ held: string }>`select concat_ws(',',
      (select count(*) from payments where workspace_id = ${id}::uuid),
      (select count(*) from receipts where workspace_id = ${id}::uuid),
      (select count(*) from costs where workspace_id = ${id}::uuid),
      (select count(*) from settings where workspace_id = ${id}::uuid),
      (select count(*) from cost_log where workspace_id = ${id}::uuid),
      (select count(*) from agent_clients where workspace_id = ${id}::uuid)) as held`.execute(db);
  return rows[0]?.held ?? '';
}

test("deleting a workspace deletes only its own rows; another workspace's stay", async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await new DbPayments(db, scopeFor(acme)).load(importedDoc(), '2026-12-01T10:00');
    await new DbCosts(db, scopeFor(acme)).keep(makeStoredTool({ id: 'CO-002' }), ADDED, 0);
    await workspaceStores(db, scopeFor(acme)).settings.keep('{"currency":"EUR"}', null);
    await new DbCosts(db, scopeFor(lumen)).keep(makeStoredTool({ id: 'CO-003' }), ADDED, 0);
    await workspaceStores(db, scopeFor(lumen)).access.addClient({ id: randomUUID(), ...makeRegistration() });
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    const workspaces = await sql<{ id: string }>`select id::text from workspaces`.execute(db);
    assert.deepEqual(
      [workspaces.rows, await held(db, acme), await held(db, lumen)],
      [[{ id: lumen }], '0,0,0,0,0,0', '0,0,1,0,1,1'],
    );
  });
});

test("deleting the copy's workspace also deletes the rows that name no workspace, so the next owner gets none", async () => {
  await withMigrated(async (db) => {
    const unclaimed = workspaceStores(db, COPY_WORKSPACE);
    await unclaimed.settings.keep('{"currency":"EUR"}', null);
    await unclaimed.agentKeys.keep(DIGEST);
    const { rows } = await sql<{
      id: string;
    }>`insert into workspaces (name) values ('Acme') returning id::text`.execute(db);
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(rows[0]?.id ?? '');
    const left = await sql<{ left: string }>`select concat_ws(',',
        (select count(*) from settings), (select count(*) from agent_key), (select count(*) from workspaces)) as left`.execute(
      db,
    );
    assert.deepEqual(left.rows, [{ left: '0,0,0' }]);
  });
});
