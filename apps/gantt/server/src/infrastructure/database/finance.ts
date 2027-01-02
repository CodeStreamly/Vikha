// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's money settings in the database: its planning rates, whose each taken from a source is, and since when it
 * has payments.
 *
 * @remarks
 * They are one row, which stands beside the payments: whoever writes it, or adds or deletes payments, first takes the
 * turn of the workspace's money ({@link holdMoney}).
 *
 * @security whoever may save a payment, and whoever reads a plan - the rates reach the database only as bound
 * parameters, and every statement names the workspace
 */
import { sql, type InsertQueryBuilder, type InsertResult, type RawBuilder } from 'kysely';
import { z } from 'zod';
import { withoutPayments } from '../../domain/planningRates.ts';
import type { StoredFinance } from '../../domain/stored.ts';
import { minuteOf } from './connection.ts';
import type { In } from './queries.ts';
import type { Database } from './schema.ts';

/** The planning rates as kept. */
const RATES = z.record(z.string(), z.number());

/** Whose the rates taken from a source are, as kept. */
const RATE_SOURCES = z.record(z.string(), z.object({ name: z.string(), day: z.iso.date() }));

/** The columns read. */
const COLUMNS = ['reporting', 'rates', 'rate_sources', 'paid_share', 'since'] as const;

/** The row as read. */
interface FinanceRow {
  readonly reporting: string;
  readonly rates: unknown;
  readonly rate_sources: unknown;
  readonly paid_share: string;
  readonly since: string | null;
}

/** The row as the settings it keeps. */
function settingsIn(row: FinanceRow): StoredFinance {
  return {
    reporting: row.reporting,
    rates: RATES.parse(row.rates),
    rateSources: RATE_SOURCES.parse(row.rate_sources),
    paidShare: Number(row.paid_share),
    since: row.since === null ? null : minuteOf(row.since),
  };
}

/**
 * Hold the workspace's money until this transaction ends, once every save before it that added or deleted payments, or
 * wrote these settings, is over.
 *
 * @remarks
 * A transaction-level advisory lock on the payments and the workspace, taken once the workspace's own row is held and
 * before a row of the payments or of the settings: a file of payments writes the settings it read, and nobody else
 * writes them in between. Another workspace's saves never wait for it (PostgreSQL 17, Advisory Locks).
 *
 * The settings' row is held right after it, for the servers of 0.24.1, which run beside this one while it takes their
 * place: they know no such turn and lock both tables whole, the settings first. Asking for the row, kept or not, waits
 * for that lock with nothing of either table held, and holds it off in its turn (PostgreSQL 17, Explicit Locking).
 */
export async function holdMoney({ db, scope }: In): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('payments'), hashtext((${scope})::text))`.execute(db);
  await db.selectFrom('finance').select('id').where('workspace_id', '=', scope).forUpdate().execute();
}

/** The workspace's money settings; null when it has none. */
export async function financeKept({ db, scope }: In): Promise<StoredFinance | null> {
  const row = await db
    .selectFrom('finance')
    .select(COLUMNS)
    .where('id', '=', 1)
    .where('workspace_id', '=', scope)
    .executeTakeFirst();
  return row === undefined ? null : settingsIn(row);
}

/** What a write puts in place of the columns there, each as a piece of the statement. */
interface Over {
  readonly rates?: RawBuilder<string>;
  readonly rate_sources?: RawBuilder<string>;
  readonly paid_share?: RawBuilder<string>;
  readonly since?: RawBuilder<string | null>;
}

/** Every column as the settings being written have it. */
const AS_WRITTEN: Over = {
  rates: sql`excluded.rates`,
  rate_sources: sql`excluded.rate_sources`,
  paid_share: sql`excluded.paid_share`,
  since: sql`excluded.since`,
};

/** The statement that writes these as the workspace's first settings, or these columns over those there. */
function writing(
  { db, scope }: In,
  { reporting, rates, rateSources, paidShare, since }: StoredFinance,
  over: Over,
): InsertQueryBuilder<Database, 'finance', InsertResult> {
  return db
    .insertInto('finance')
    .values({
      ...{ id: 1, workspace_id: scope, reporting, paid_share: paidShare, since },
      ...{ rates: JSON.stringify(rates), rate_sources: JSON.stringify(rateSources) },
    })
    .onConflict((there) => there.columns(['workspace_id', 'id']).doUpdateSet(over));
}

/** Keep that the workspace has payments since then, with these settings when it has none: those it has stay. */
export async function startFinance(at: In, starting: StoredFinance): Promise<void> {
  await writing(at, starting, { since: sql`coalesce(finance.since, excluded.since)` }).execute();
}

/** Keep these settings in place of those there, which the caller read once it held the workspace's money. */
export async function replaceFinance(at: In, settings: StoredFinance): Promise<void> {
  await writing(at, settings, AS_WRITTEN).execute();
}

/** Keep the rates taken from a source beside those there, which always win; answers the settings as they are then. */
export async function addRates(at: In, taken: StoredFinance): Promise<StoredFinance> {
  const row = await writing(at, taken, {
    rates: sql`excluded.rates || finance.rates`,
    rate_sources: sql`(excluded.rate_sources - array(select jsonb_object_keys(finance.rates)))
      || finance.rate_sources`,
  })
    .returning(COLUMNS)
    .executeTakeFirstOrThrow();
  return settingsIn(row);
}

/**
 * Delete the settings once no payment of the workspace is left, but the rates taken from a source for a procurement it
 * still has, a deleted one that may be restored too: a total stays at the rate it was taken at.
 */
export async function endFinance(at: In): Promise<void> {
  const { db, scope } = at;
  const row = await db
    .deleteFrom('finance')
    .where('workspace_id', '=', scope)
    .where((eb) =>
      eb.not(eb.exists(eb.selectFrom('payments').select('payments.id').where('payments.workspace_id', '=', scope))),
    )
    .returning([
      ...COLUMNS,
      sql<string[]>`array(select distinct currency from costs where workspace_id = ${scope})`.as('used'),
    ])
    .executeTakeFirst();
  const left = row === undefined ? null : withoutPayments(settingsIn(row), new Set(row.used));
  if (left !== null) await addRates(at, left);
}
