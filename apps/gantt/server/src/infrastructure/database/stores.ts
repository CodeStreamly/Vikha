// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The small stores in the database: the shared settings, the last night update, the switch of the night updates, the
 * copy's update channel and the NBU's rates once fetched.
 */
import type { NightRun } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import type { ChannelStore, NightLog, NightSwitchStore, RatesCache, SettingsStore } from '../../application/ports.ts';
import type { ChosenChannel } from '../../application/updatePorts.ts';
import type { Channel } from '../../domain/channels.ts';
import { settingsUnchanged, type KeptSettings } from '../../domain/conflict.ts';
import { settingsOf, settingsText } from '../settings.ts';
import { DbAgentAccess } from './access.ts';
import { DbAgentKeys } from './agentKeys.ts';
import { changing } from './changes.ts';
import { DbStore, withinWorkspace, WorkspaceStore, type In, type Scope } from './queries.ts';
import type { Database } from './schema.ts';

/** The workspace's kept settings with their version, read in `db`; null before anyone saved any. */
async function keptIn({ db, scope }: In): Promise<KeptSettings | null> {
  const { rows } = await sql<{ value: unknown; version: number }>`SELECT value, version FROM settings
    WHERE workspace_id = ${scope}`.execute(db);
  const [row] = rows;
  return row === undefined ? null : { settings: settingsOf(row.value), version: row.version };
}

/** The shared settings in the database. */
export class DbSettings extends WorkspaceStore implements SettingsStore {
  /** The settings kept with their version; null before anyone saved any. */
  read(): Promise<KeptSettings | null> {
    return keptIn(this.in());
  }

  /**
   * Keep the settings the page sent, validated here, when the kept ones are still at the version it read; returns
   * them with their new version.
   *
   * @remarks
   * Two saves of one workspace's settings take turns on a transaction-level advisory lock on the settings and the
   * workspace, so the second reads the first's version; saves in two workspaces never wait on each other.
   *
   * @throws RefusedError in a copy that holds no workspace, and nothing is kept.
   */
  async keep(document: string, seen: number | null): Promise<KeptSettings> {
    const settings = settingsText(document);
    return await withinWorkspace(this.#saved(settings, seen));
  }

  /** Keep the validated settings over the version the page read, in one transaction; them with their new version. */
  async #saved(settings: KeptSettings['settings'], seen: number | null): Promise<KeptSettings> {
    return await changing(this.in(), async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('settings'), hashtext((${this.scope})::text))`.execute(trx);
      const kept = await keptIn(this.in(trx));
      settingsUnchanged(kept, seen, settings);
      const version = (kept?.version ?? 0) + 1;
      const value = JSON.stringify(settings);
      await trx
        .insertInto('settings')
        .values({ id: 1, value, version, workspace_id: this.scope })
        .onConflict((c) =>
          c.columns(['workspace_id', 'id']).doUpdateSet({ value, version, updated_at: sql<string>`now()` }),
        )
        .execute();
      return { settings, version };
    });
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

/** The switch of the copy's night updates in the database: one row, the last turn with who made it, replaced by the next. */
export class DbNightSwitch extends DbStore implements NightSwitchStore {
  /** Whether it was last turned on; null before anyone turned it. */
  async read(): Promise<boolean | null> {
    const row = await this.db.selectFrom('night_switches').select('is_on').where('id', '=', 1).executeTakeFirst();
    return row?.is_on ?? null;
  }

  /** Keep the turn in place of the last, with who made it. */
  async keep(isOn: boolean, by: string): Promise<void> {
    const turn = { is_on: isOn, chosen_by: by };
    const first = this.db.insertInto('night_switches').values({ id: 1, ...turn });
    await first.onConflict((c) => c.column('id').doUpdateSet({ ...turn, updated_at: sql`now()` })).execute();
  }
}

/** When the choice was kept, as ISO 8601 in UTC. */
const CHOSEN_AT = sql<string>`to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`.as('at');

/** The copy's update channel in the database: one row, the last choice with who made it, replaced by the next. */
export class DbChannel extends DbStore implements ChannelStore {
  /** The last choice; null before anyone chose. */
  async read(): Promise<ChosenChannel | null> {
    const row = await this.db
      .selectFrom('update_channels')
      .select(['channel', 'chosen_by as by', CHOSEN_AT])
      .where('id', '=', 1)
      .executeTakeFirst();
    return row ?? null;
  }

  /** Keep the choice in place of the last, with who made it; it with the moment it was kept. */
  async keep(channel: Channel, by: string): Promise<ChosenChannel> {
    return await this.db
      .insertInto('update_channels')
      .values({ id: 1, channel, chosen_by: by })
      .onConflict((c) => c.column('id').doUpdateSet({ channel, chosen_by: by, updated_at: sql`now()` }))
      .returning(['channel', 'chosen_by as by', CHOSEN_AT])
      .executeTakeFirstOrThrow();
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

/** The stores kept per workspace beside the money: its settings, its agent key and its agents' access. */
interface WorkspaceStores {
  readonly settings: DbSettings;
  readonly agentKeys: DbAgentKeys;
  readonly access: DbAgentAccess;
}

/** The stores of one workspace's settings, agent key and agents' access. */
export function workspaceStores(db: Kysely<Database>, scope: Scope): WorkspaceStores {
  return {
    settings: new DbSettings(db, scope),
    agentKeys: new DbAgentKeys(db, scope),
    access: new DbAgentAccess(db, scope),
  };
}
