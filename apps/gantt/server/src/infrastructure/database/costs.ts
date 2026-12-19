// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The procurements store in the database: procurements and referral fees, the client payments a fee was paid for,
 * and the log.
 *
 * @remarks
 * A deleted procurement keeps its row, marked deleted, so «Undo» can bring it back and its id is never given twice;
 * only the rows not deleted are read as the procurements.
 */
import { moneyFromDecimal, type CostAction, type LogEntry } from '@vikha/domain';
import { sql, type Selectable, type Transaction } from 'kysely';
import { z } from 'zod';
import type { CostsStore, Opened } from '../../application/ports.ts';
import type { StoredCost } from '../../domain/stored.ts';
import { logOf, moneyColumns, ownedRows, OwnerStore, ownersWithLog, writeLog, type Db, type In } from './queries.ts';
import { entryOf, sourceOf } from './rows.ts';
import type { CostPaymentsTable, CostsTable, Database } from './schema.ts';

/** The actions of a procurement's log. */
const ACTIONS = ['cost.add', 'cost.edit', 'cost.delete', 'cost.restore'] as const;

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

/** The procurements deleted. */
const DELETED = { ...COSTS, deleted: true } as const;

/** The procurements not deleted. */
const LIVE = { ...COSTS, deleted: false } as const;

/** The client payments a fee was paid for. */
const LINKS = { owner: 'cost', table: 'cost_payments' } as const;

/** Every procurement, or the one with this id, deleted or not as `of` says, with its payments and log. */
async function costsOf(at: In, of: typeof LIVE | typeof DELETED, id: string | null): Promise<StoredCost[]> {
  const [costs, log] = await ownersWithLog<Selectable<CostsTable>>(at, of, id);
  const links = await ownedRows<Selectable<CostPaymentsTable>>(at, LINKS, id);
  return costs.map((c) =>
    costOf(
      c,
      links.filter((x) => x.cost_id === c.id).map((x) => x.payment_id),
      log.filter((e) => e.owner === c.id).map((e) => entryOf(e, ACTIONS)),
    ),
  );
}

/** The columns of a procurement but its id. */
function costColumns(cost: StoredCost): Omit<Selectable<CostsTable>, 'id' | 'deleted' | 'workspace_id'> {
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

/**
 * Insert or replace a procurement and the payments it names.
 *
 * @remarks
 * Keyed by the workspace and the id; while the key on the id alone stays beside it (#244), an id another workspace
 * holds is refused first, under the advisory lock the caller holds on the id.
 *
 * @throws RangeError when the id is held by another workspace's procurement, which is left as it was.
 */
async function upsert({ db, scope }: In, id: string, cost: StoredCost): Promise<void> {
  const columns = costColumns(cost);
  const { rows } = await sql`SELECT 1 FROM costs WHERE id = ${id} AND workspace_id IS DISTINCT FROM ${scope}`.execute(
    db,
  );
  if (rows.length > 0) throw new RangeError(`procurement ${id} is another workspace's`);
  await db
    .insertInto('costs')
    .values({ id, ...columns, workspace_id: scope })
    .onConflict((c) => c.columns(['workspace_id', 'id']).doUpdateSet(columns))
    .execute();
  await db
    .deleteFrom('cost_payments')
    .where('cost_id', '=', id)
    .where('workspace_id', 'is not distinct from', scope)
    .execute();
  const payments = cost.payments ?? [];
  if (payments.length > 0) {
    const links = payments.map((paymentId, position) => ({
      ...{ cost_id: id, position, payment_id: paymentId },
      workspace_id: scope,
    }));
    await db.insertInto('cost_payments').values(links).execute();
  }
}

/** The procurements store in the database. */
export class DbCosts extends OwnerStore<StoredCost> implements CostsStore {
  /** Procurements own their client payments and log. */
  protected readonly owner = { key: 'cost', noun: 'procurement', actions: ACTIONS } as const;

  /** Every procurement, or the one with this id. */
  protected read(db: Db, id: string | null): Promise<StoredCost[]> {
    return costsOf(this.in(db), LIVE, id);
  }

  /** The procurement as it was deleted, with its log; null when none with this id is deleted. */
  async deleted(id: string): Promise<StoredCost | null> {
    return (await costsOf(this.in(), DELETED, id))[0] ?? null;
  }

  /**
   * Every id ever given in the copy, deleted ones included.
   *
   * @remarks
   * Read across every workspace on purpose: a procurement's id is unique in the whole database while the key on the
   * id alone stays beside the one per workspace (#244), so a new one never takes an id another workspace holds.
   */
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
      await upsert(this.in(trx), id, cost);
      return this.logged(trx, id, entry);
    });
  }

  /**
   * Mark the procurement deleted and log the change, in one transaction, when still as opened; returns the log.
   *
   * @throws RangeError when the workspace holds no procurement of this id, and nothing is logged.
   */
  async remove(opened: Opened, entry: LogEntry<CostAction>): Promise<LogEntry<CostAction>[]> {
    const { id } = opened;
    await this.db.transaction().execute(async (trx) => {
      await this.unchanged(trx, opened);
      if (!(await this.#mark(trx, id, true))) throw new RangeError(`no procurement ${id}`);
      await writeLog(this.in(trx), 'cost', [id, entry]);
    });
    return (await logOf(this.in(), 'cost', id)).map((e) => entryOf(e, ACTIONS));
  }

  /** Bring the deleted procurement back and log the change, in one transaction, when its log is still as opened. */
  restore(opened: Opened, entry: LogEntry<CostAction>): Promise<StoredCost> {
    const { id } = opened;
    return this.db.transaction().execute(async (trx) => {
      await this.unchanged(trx, opened);
      if (!(await this.#mark(trx, id, false))) throw new RangeError(`no deleted procurement ${id}`);
      return this.logged(trx, id, entry);
    });
  }

  /** Mark the workspace's procurement of this id deleted, or back, when it is not so yet; false when none was. */
  async #mark(trx: Transaction<Database>, id: string, deleted: boolean): Promise<boolean> {
    const changed = await trx
      .updateTable('costs')
      .set({ deleted })
      .where('id', '=', id)
      .where('workspace_id', 'is not distinct from', this.scope)
      .where('deleted', '=', !deleted)
      .executeTakeFirst();
    return changed.numUpdatedRows > 0n;
  }
}
