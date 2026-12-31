// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The National Bank of Ukraine's rates in the database, shared by every workspace of the copy.
 *
 * @remarks
 * The table keeps what the bank says itself, hryvnias for one unit, so the hryvnia is at 1. An earlier version kept
 * single rates and never the hryvnia's: a day is whole only when that one is among its rows.
 */
import type { RatesCache } from '../../application/ports.ts';
import type { DayRates } from '../../domain/planningRates.ts';
import { REPORTING } from '../../domain/recording.ts';
import { BANK } from '../frankfurter.ts';
import { DbStore } from './queries.ts';

/** The currency the bank's rates are in. */
const HRYVNIA = 'UAH';

/** A row of the table as read. */
interface RateRow {
  readonly day: string;
  readonly currency: string;
  readonly uah_per_unit: string;
}

/** The columns read. */
const COLUMNS = ['day', 'currency', 'uah_per_unit'] as const;

/** The rows of one day as its list; null when they are not a whole one. */
function listOf(rows: readonly RateRow[]): DayRates | null {
  const hryvnias = new Map(rows.map((row) => [row.currency, Number(row.uah_per_unit)]));
  const [first] = rows;
  const dollar = hryvnias.get(REPORTING);
  if (first === undefined || dollar === undefined || !hryvnias.has(HRYVNIA)) return null;
  return { name: BANK, day: first.day, dollars: new Map([...hryvnias].map(([code, unit]) => [code, unit / dollar])) };
}

/** The bank's rates in the database. */
export class DbRates extends DbStore implements RatesCache {
  /** The list kept for the day; null when none is, or only some of its rates are. */
  async whole(day: string): Promise<DayRates | null> {
    return listOf(await this.db.selectFrom('nbu_rates').select(COLUMNS).where('day', '=', day).execute());
  }

  /** The latest whole list kept for a day from this one to that one; null when none is. */
  async latest(from: string, to: string): Promise<DayRates | null> {
    const rows = await this.db
      .selectFrom('nbu_rates')
      .select(COLUMNS)
      .where('day', '=', (eb) =>
        eb
          .selectFrom('nbu_rates as whole')
          .select((of) => of.fn.max('whole.day').as('day'))
          .where('whole.currency', '=', HRYVNIA)
          .where('whole.day', '>=', from)
          .where('whole.day', '<=', to),
      )
      .execute();
    return listOf(rows);
  }

  /** Keep the list for this day in one statement; a rate kept for it already stays, and one without the hryvnia is not kept. */
  async keep(day: string, { dollars }: DayRates): Promise<void> {
    const hryvnia = dollars.get(HRYVNIA);
    if (hryvnia === undefined) return;
    const rows = [...dollars].map(([currency, unit]) => ({ day, currency, uah_per_unit: unit / hryvnia }));
    await this.db
      .insertInto('nbu_rates')
      .values(rows)
      .onConflict((c) => c.columns(['day', 'currency']).doNothing())
      .execute();
  }
}
