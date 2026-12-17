// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The procurements store in the database: procurements and referral fees, the client payments a fee was paid for,
 * and the log, which outlives a deleted procurement so its id is never given twice.
 */
import { moneyFromDecimal, type CostAction, type LogEntry } from '@vikha/domain';
import { sql, type Selectable, type Transaction } from 'kysely';
import { z } from 'zod';
import type { CostsStore, Opened } from '../../application/ports.ts';
import type { StoredCost } from '../../domain/stored.ts';
import { logOf, moneyColumns, ownedRows, OwnerStore, ownersWithLog, writeLog, type Db } from './queries.ts';
import { entryOf, sourceOf } from './rows.ts';
import type { CostPaymentsTable, CostsTable, Database } from './schema.ts';

/** The actions of a procurement's log. */
const ACTIONS = ['cost.add', 'cost.edit', 'cost.delete'] as const;

/** What a procurement is. */
const KIND = z.enum(['tool', 'contractor', 'other', 'fee']);

/** How often it is paid. */
const BILLING = z.enum(['month', 'year', 'once']);

/** A procurement row as the domain keeps it, with the payments it names and its log. */
function costOf(c: Selectable<CostsTable>, payments: string[], log: LogEntry<CostAction>[]): StoredCost {
  const kind = KIND.parse(c.kind);
  return {
    id: c.id,
    kind,
    title: c.title,
    vendor: c.vendor,
    project: c.project,
    amount: moneyFromDecimal(c.amount, c.currency),
    billing: BILLING.parse(c.billing),
    from: c.from_day,
    to: c.to_day,
    seats: c.seats,
    owner: c.owner,
    note: c.note,
    log,
    ...(kind === 'fee' ? { payments } : {}),
    ...(c.rate === null ? {} : { rate: Number(c.rate) }),
    ...sourceOf(c.rate_source),
  };
}

/** The procurements, by the day they start. */
const COSTS = { owner: 'cost', table: 'costs', order: 'from_day' } as const;

/** The client payments a fee was paid for. */
const LINKS = { owner: 'cost', table: 'cost_payments' } as const;

/** Every procurement, or the one with this id, with its payments and log. */
async function costsOf(db: Db, id: string | null): Promise<StoredCost[]> {
  const [costs, log] = await ownersWithLog<Selectable<CostsTable>>(db, COSTS, id);
  const links = await ownedRows<Selectable<CostPaymentsTable>>(db, LINKS, id);
  return costs.map((c) =>
    costOf(
      c,
      links.filter((x) => x.cost_id === c.id).map((x) => x.payment_id),
      log.filter((e) => e.owner === c.id).map((e) => entryOf(e, ACTIONS)),
    ),
  );
}

/** The columns of a procurement but its id. */
function costColumns(cost: StoredCost): Omit<Selectable<CostsTable>, 'id'> {
  return {
    kind: cost.kind,
    title: cost.title,
    vendor: cost.vendor,
    project: cost.project,
    ...moneyColumns(cost.amount),
    billing: cost.billing,
    from_day: cost.from,
    to_day: cost.to,
    seats: cost.seats,
    owner: cost.owner,
    note: cost.note,
    rate: cost.rate === undefined || cost.rate === null ? null : String(cost.rate),
    rate_source: cost.rateSource ?? null,
  };
}

/** Insert or replace a procurement and the payments it names. */
async function upsert(trx: Transaction<Database>, id: string, cost: StoredCost): Promise<void> {
  const columns = costColumns(cost);
  await trx
    .insertInto('costs')
    .values({ id, ...columns })
    .onConflict((c) => c.column('id').doUpdateSet(columns))
    .execute();
  await trx.deleteFrom('cost_payments').where('cost_id', '=', id).execute();
  const payments = cost.payments ?? [];
  if (payments.length > 0) {
    const links = payments.map((paymentId, position) => ({ cost_id: id, position, payment_id: paymentId }));
    await trx.insertInto('cost_payments').values(links).execute();
  }
}

/** The procurements store in the database. */
export class DbCosts extends OwnerStore<StoredCost> implements CostsStore {
  /** Procurements own their client payments and log. */
  protected readonly owner = { key: 'cost', noun: 'procurement', actions: ACTIONS } as const;

  /** Every procurement, or the one with this id. */
  protected read(db: Db, id: string | null): Promise<StoredCost[]> {
    return costsOf(db, id);
  }

  /** Every id ever given, deleted ones included. */
  async ids(): Promise<string[]> {
    const rows = await sql<{ id: string }>`SELECT id FROM costs UNION SELECT cost_id FROM cost_log ORDER BY 1`.execute(
      this.db,
    );
    return rows.rows.map((r) => r.id);
  }

  /** Insert or replace the procurement and log the change, in one transaction, when it is still at version `seen`. */
  keep(cost: StoredCost, entry: LogEntry<CostAction>, seen: number): Promise<StoredCost> {
    const id = cost.id ?? '';
    return this.db.transaction().execute(async (trx) => {
      await this.unchanged(trx, { id, seen });
      await upsert(trx, id, cost);
      return this.logged(trx, id, entry);
    });
  }

  /** Delete the procurement and log the change, in one transaction, when it is still as opened; returns the whole log. */
  async remove(opened: Opened, entry: LogEntry<CostAction>): Promise<LogEntry<CostAction>[]> {
    const { id } = opened;
    await this.db.transaction().execute(async (trx) => {
      await this.unchanged(trx, opened);
      await trx.deleteFrom('costs').where('id', '=', id).execute();
      await writeLog(trx, 'cost', [id, entry]);
    });
    return (await logOf(this.db, 'cost', id)).map((e) => entryOf(e, ACTIONS));
  }
}
