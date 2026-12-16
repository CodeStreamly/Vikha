// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The small stores in the database: the shared settings, the last night update and the NBU's rates once fetched.
 */
import type { NightRun, Settings } from '@vikha/domain';
import { sql } from 'kysely';
import type { NightLog, RatesCache, SettingsStore } from '../../application/ports.ts';
import { settingsOf, settingsText } from '../settings.ts';
import { DbStore } from './queries.ts';

/** The shared settings in the database. */
export class DbSettings extends DbStore implements SettingsStore {
  /** The settings kept; null before anyone saved any. */
  async read(): Promise<Settings | null> {
    const row = await this.db.selectFrom('settings').select('value').where('id', '=', 1).executeTakeFirst();
    return row === undefined ? null : settingsOf(row.value);
  }

  /** Keep the settings the page sent, validated here; returns them. */
  async keep(document: string): Promise<Settings> {
    const settings = settingsText(document);
    const value = JSON.stringify(settings);
    await this.db
      .insertInto('settings')
      .values({ id: 1, value })
      .onConflict((c) =>
        c.column('id').doUpdateSet((eb) => ({ value: eb.ref('excluded.value'), updated_at: sql<string>`now()` })),
      )
      .execute();
    return settings;
  }
}

/** The last night update in the database: one row, replaced by the next. */
export class DbNightLog extends DbStore implements NightLog {
  /** The last one started; null before any. */
  async last(): Promise<NightRun | null> {
    const row = await this.db
      .selectFrom('night_updates')
      .select(['version', 'started_at'])
      .where('id', '=', 1)
      .executeTakeFirst();
    return row === undefined ? null : { version: row.version, at: row.started_at };
  }

  /** Keep the one just started in place of the last. */
  async keep(run: NightRun): Promise<void> {
    await this.db
      .insertInto('night_updates')
      .values({ id: 1, version: run.version, started_at: run.at })
      .onConflict((c) =>
        c.column('id').doUpdateSet({ version: run.version, started_at: run.at, updated_at: sql`now()` }),
      )
      .execute();
  }
}

/** The NBU's rates in the database. */
export class DbRates extends DbStore implements RatesCache {
  /** The rate kept, or null. */
  async get(day: string, currency: string): Promise<number | null> {
    const row = await this.db
      .selectFrom('nbu_rates')
      .select('uah_per_unit')
      .where('day', '=', day)
      .where('currency', '=', currency)
      .executeTakeFirst();
    return row === undefined ? null : Number(row.uah_per_unit);
  }

  /** Keep a rate; one kept already stays. */
  async put(day: string, currency: string, uah: number): Promise<void> {
    await this.db
      .insertInto('nbu_rates')
      .values({ day, currency, uah_per_unit: uah })
      .onConflict((c) => c.columns(['day', 'currency']).doNothing())
      .execute();
  }
}
