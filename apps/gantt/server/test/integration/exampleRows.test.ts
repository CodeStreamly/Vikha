// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The example's rows deleted on a real PostgreSQL, in the transaction that keeps the workspace without it: its
 * payments with all they hold, its procurements with their history (deleted ones too), its members and its planning
 * rates; a person's own rows, and another workspace's, stay.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type CostAction } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail, makeLogEntry, makeReceipt, makeStoredFee, makeStoredTool } from '../factories.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { queriesOf, twoWorkspaces, withMigrated } from './databases.ts';

/** A step of a procurement's history by the PM's seat with this comment. */
const step = (action: CostAction, comment: string): ReturnType<typeof makeLogEntry<CostAction>> =>
  makeLogEntry(action, { by: 'acct-pm', comment });

/** The change that keeps the workspace without the example, which leaves with these payments. */
function makeLeaving(payments: readonly string[]): WorkspaceEntry {
  const procurements = { by: 'acct-pm', reason: '^Set up$' };
  const gone = { payments, members: [makeEmail('nadia')], procurements };
  return { by: makeEmail(), comment: '', summary: 'Deleted the example', gone };
}

/** The example's rows in the workspace: the fixtures' payments, money received, a tool, one deleted, a member. */
async function plantExample(db: Kysely<Database>, id: string): Promise<void> {
  const [payments, costs] = [new DbPayments(db, scopeFor(id)), new DbCosts(db, scopeFor(id))];
  await payments.load(importedDoc(), '2026-12-01T10:00');
  await payments.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], makeLogEntry('receipt.add', { comment: 'x' }));
  await costs.keep(makeStoredTool({ id: 'CO-101' }), step('cost.add', 'Set up'), 0);
  await costs.keep(makeStoredTool({ id: 'CO-102' }), step('cost.add', 'Set up'), 0);
  await costs.remove({ id: 'CO-102', seen: 1 }, step('cost.delete', 'Not needed'));
  const member = workspaceMember({ email: makeEmail('nadia'), person: 'acct-nadia', role: 'manager' });
  await new DbMembers(db).keep(id, { member, by: makeEmail(), note: 'Set up' });
}

/** A person's own rows beside them: a payment, a fee paid for it and for one of the example's, a member. */
async function plantOwn(db: Kysely<Database>, id: string): Promise<void> {
  const imported = importedDoc();
  const own = { ...storedPayment('PL-1', imported), id: 'OWN-1', received: [] };
  await new DbPayments(db, scopeFor(id)).load({ ...imported, payments: [own] }, '2026-12-01T10:00');
  const fee = makeStoredFee({ id: 'CO-103', payments: ['PL-1', 'OWN-1'] });
  await new DbCosts(db, scopeFor(id)).keep(fee, step('cost.add', 'Ours'), 0);
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'member' });
  await new DbMembers(db).keep(id, { member, by: makeEmail(), note: '' });
}

/** What the workspace holds: its payments, its procurements' ids ever given, its fees' payments, members and rates. */
async function heldIn(db: Kysely<Database>, id: string): Promise<unknown[]> {
  const [payments, costs] = [new DbPayments(db, scopeFor(id)), new DbCosts(db, scopeFor(id))];
  return [
    (await payments.all()).map((payment) => payment.id).sort(),
    await costs.ids(),
    (await costs.all()).flatMap((cost) => cost.payments ?? []),
    (await new DbMembers(db).kept(id)).map((member) => member.email),
    (await payments.finance()) === null,
  ];
}

/** The workspace with this id kept without the example, which leaves with these payments. */
function clear(db: Kysely<Database>, id: string, payments: readonly string[]): Promise<void> {
  const store = new DbWorkspaces(db, new Sealer(makeKey()));
  return store.keepChange({ id, address: 'acme', ...makeWorkspaceDraft() }, makeLeaving(payments));
}

/** The ids of the fixtures' payments. */
const PAYMENTS = ['PL-1', 'PL-2', 'PL-3', 'PL-5'];

test("AC5: the example's rows go and the person's own stay, their fee no longer naming a payment that went", async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    await plantOwn(db, acme);
    await clear(db, acme, PAYMENTS);
    const left = await sql<{ left: string }>`SELECT concat_ws(',', (SELECT count(*) FROM receipts),
      (SELECT count(*) FROM payment_log), (SELECT count(*) FROM workspace_log)) AS left`.execute(db);
    assert.deepEqual(
      [await heldIn(db, acme), left.rows[0]?.left],
      [[['OWN-1'], ['CO-103'], ['OWN-1'], ['omar@acme.example'], false], '0,0,1'],
    );
  });
});

test('AC5: with no payment left the planning rates go too, and another workspace keeps every row', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await plantExample(db, acme);
    await plantExample(db, lumen);
    await clear(db, acme, PAYMENTS);
    assert.deepEqual(
      [await heldIn(db, acme), await heldIn(db, lumen)],
      [
        [[], [], [], [], true],
        [PAYMENTS, ['CO-101', 'CO-102'], [], ['nadia@acme.example'], false],
      ],
    );
  });
});

test('AC5: a change to the settings that leaves nothing behind deletes no row', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const entry = { by: makeEmail(), comment: '', summary: 'Renamed' };
    await store.keepChange({ id: acme, address: 'acme', ...makeWorkspaceDraft() }, entry);
    const held = await heldIn(db, acme);
    assert.deepEqual(held, [PAYMENTS, ['CO-101', 'CO-102'], [], ['nadia@acme.example'], false]);
  });
});

test('AC5: an example of one payment and one of three leave in the same number of queries', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await plantExample(db, acme);
    const one = await queriesOf(db, (counting) => clear(counting, acme, ['PL-1']));
    const rest = await queriesOf(db, (counting) => clear(counting, acme, PAYMENTS));
    assert.deepEqual([one, rest], [9, 9]);
  });
});
