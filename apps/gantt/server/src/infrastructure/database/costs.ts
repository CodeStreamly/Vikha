// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The procurements store in the database: procurements, referral fees with the client payments each was paid for, the
 * company's other costs with their category, and the log.
 *
 * @remarks
 * A deleted procurement keeps its row, marked deleted, so «Undo» can bring it back and its id is never given twice;
 * only the rows not deleted are read as the procurements.
 */
import { COST_CATEGORIES, COST_KINDS, moneyFromDecimal, type CostAction, type LogEntry } from '@vikha/domain';
import { sql, type Selectable, type Transaction } from 'kysely';
import { z } from 'zod';
import type { CostsStore, Opened } from '../../application/ports.ts';
import type { StoredCost } from '../../domain/stored.ts';
import { HeldRecords } from './heldRecords.ts';
import { logOf, ownedRows, OwnerStore, ownersWithLog, writeLog } from './ownerStore.ts';
import { moneyColumns, type Db, type In } from './queries.ts';
import { authoredOf, sourceOf } from './rows.ts';
import type { CostPaymentsTable, CostsTable, Database } from './schema.ts';
import { changingKept } from './workspaceRow.ts';

/** The actions of a procurement's log. */
const ACTIONS = ['cost.add', 'cost.edit', 'cost.delete', 'cost.restore'] as const;

/** What a procurement is. */
const KIND = z.enum(COST_KINDS);

/** What another cost of the company is for. */
const CATEGORY = z.enum(COST_CATEGORIES);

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
    ...(c.category === null ? {} : { category: CATEGORY.parse(c.category) }),
    ...(c.rate === null ? {} : { rate: Number(c.rate) }),
    ...sourceOf(c.rate_source),
  };
}

/** The procurements. */
const COSTS = { owner: 'cost', table: 'costs' } as const;

/** The procurements deleted. */
const DELETED = { ...COSTS, deleted: true } as const;

/** The procurements not deleted. */
const LIVE = { ...COSTS, deleted: false } as const;

/** The client payments a fee was paid for. */
const LINKS = { owner: 'cost', table: 'cost_payments' } as const;

/** The procurements with these ids, deleted or not as `of` says, each with its payments and log. */
async function costsOf(at: In, of: typeof LIVE | typeof DELETED, ids: readonly string[]): Promise<StoredCost[]> {
  const [costs, log] = await ownersWithLog<Selectable<CostsTable>>(at, of, ids);
  const links = await ownedRows<Selectable<CostPaymentsTable>>(at, LINKS, ids);
  return costs.map((c) =>
    costOf(
      c,
      links.filter((x) => x.cost_id === c.id).map((x) => x.payment_id),
      log.filter((e) => e.owner === c.id).map((e) => authoredOf(e, ACTIONS)),
    ),
  );
}

/** The columns of a procurement but its id. */
function costColumns(cost: StoredCost): Omit<Selectable<CostsTable>, 'id' | 'deleted' | 'workspace_id'> {
  return {
    kind: cost.kind,
    category: cost.category ?? null,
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

/** Insert or replace the workspace's procurement of this id and the payments it names. */
async function upsert({ db, scope }: In, id: string, cost: StoredCost): Promise<void> {
  const columns = costColumns(cost);
  await db
    .insertInto('costs')
    .values({ id, ...columns, workspace_id: scope })
    .onConflict((c) => c.columns(['workspace_id', 'id']).doUpdateSet(columns))
    .execute();
  await db.deleteFrom('cost_payments').where('cost_id', '=', id).where('workspace_id', '=', scope).execute();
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

  /** The procurements held, each with all it owns; one deleted is held as none. */
  protected readonly held = new HeldRecords<StoredCost>({
    own: 'costs',
    owned: [
      ['cost_payments', 'cost_id'],
      ['cost_log', 'cost_id'],
    ],
  });

  /** The procurements with these ids. */
  protected read(db: Db, ids: readonly string[]): Promise<StoredCost[]> {
    return costsOf(this.in(db), LIVE, ids);
  }

  /** Procurements are listed by the day they start. */
  protected dayOf(cost: StoredCost): string {
    return cost.from;
  }

  /** The procurement as it was deleted, with its log; null when none with this id is deleted. */
  async deleted(id: string): Promise<StoredCost | null> {
    return (await costsOf(this.in(), DELETED, [id]))[0] ?? null;
  }

  /** Every id ever given in the workspace, deleted ones included. */
  async ids(): Promise<string[]> {
    const rows = await sql<{ id: string }>`SELECT id FROM costs WHERE workspace_id = ${this.scope}
      UNION SELECT cost_id FROM cost_log WHERE workspace_id = ${this.scope} ORDER BY 1`.execute(this.db);
    return rows.rows.map((r) => r.id);
  }

  /** The id of each project a procurement is kept under, once, deleted procurements included. */
  async projectIds(): Promise<string[]> {
    const rows = await this.db
      .selectFrom('costs')
      .select('project')
      .distinct()
      .where('workspace_id', '=', this.scope)
      .orderBy('project')
      .execute();
    return rows.flatMap(({ project }) => project ?? []);
  }

  /**
   * Insert or replace the procurement and log the change, in one transaction, when it is still at version `seen`.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  keep(cost: StoredCost, entry: LogEntry<CostAction>, seen: number): Promise<StoredCost> {
    const id = cost.id ?? '';
    return changingKept(this.in(), async (trx) => {
      await this.unchanged(trx, { id, seen });
      await upsert(this.in(trx), id, cost);
      return this.logged(trx, id, entry);
    });
  }

  /**
   * Mark the procurement deleted and log the change, in one transaction, when still as opened; returns the log, read in
   * it: once the delete is kept, nothing more is asked of the database to answer it.
   *
   * @throws RangeError when the workspace holds no procurement of this id, and nothing is logged.
   */
  remove(opened: Opened, entry: LogEntry<CostAction>): Promise<LogEntry<CostAction>[]> {
    return this.#marked(opened, true, async (trx) => {
      await writeLog(this.in(trx), 'cost', [opened.id, entry]);
      return (await logOf(this.in(trx), 'cost', [opened.id])).map((e) => authoredOf(e, ACTIONS));
    });
  }

  /** Bring the deleted procurement back and log the change, in one transaction, when its log is still as opened. */
  restore(opened: Opened, entry: LogEntry<CostAction>): Promise<StoredCost> {
    return this.#marked(opened, false, (trx) => this.logged(trx, opened.id, entry));
  }

  /**
   * Mark the workspace's procurement deleted, or back, when still as opened, and log it so, in one transaction.
   *
   * @throws RangeError when the workspace holds none of this id to mark so, and nothing is kept.
   */
  #marked<T>(opened: Opened, deleted: boolean, log: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return changingKept(this.in(), async (trx) => {
      await this.unchanged(trx, opened);
      const marked = await trx
        .updateTable('costs')
        .set({ deleted })
        .where('id', '=', opened.id)
        .where('workspace_id', '=', this.scope)
        .where('deleted', '=', !deleted)
        .executeTakeFirst();
      if (marked.numUpdatedRows === 0n) throw new RangeError(`no ${deleted ? '' : 'deleted '}procurement ${opened.id}`);
      return log(trx);
    });
  }
}
