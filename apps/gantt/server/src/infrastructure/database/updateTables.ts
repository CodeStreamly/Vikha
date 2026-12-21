// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's update tables, as the migrations make them, typed for Kysely.
 *
 * @remarks
 * The last update started at night and the update channel chosen (#374); `schema.ts` joins them into the database.
 */
import type { ColumnType } from 'kysely';

/** A column the database fills unless given. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;

/** The last update the copy started by itself at night, one row. */
interface NightUpdatesTable {
  id: number;
  version: string;
  started_at: string;
  updated_at: Defaulted<string>;
}

/** The copy's update channel: the last choice and who made it, one row. */
interface UpdateChannelsTable {
  id: number;
  channel: 'stable' | 'edge';
  chosen_by: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string>;
}

/** The copy's update tables by name. */
export interface UpdateTables {
  night_updates: NightUpdatesTable;
  update_channels: UpdateChannelsTable;
}
