// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** When all of the copy's data was last saved to a file, in the copy's mark, and how much there is to save (#260). */
import { sql } from 'kysely';
import type { BackupLog, DataCounts } from '../../application/backup.ts';
import { momentIn } from './rows.ts';
import { DbStore } from './queries.ts';

/** When the data was last saved, as ISO 8601 in UTC; null when it never was. */
const SAVED_AT = momentIn<string | null>('backed_up_at').as('at');

/** How many tasks, payments and people on the teams every workspace holds together. */
const TASKS = sql<number>`(SELECT count(*)::int FROM tasks)`.as('items');
const PAYMENTS = sql<number>`(SELECT count(*)::int FROM payments)`.as('payments');
const PEOPLE = sql<number>`(SELECT coalesce(sum(jsonb_array_length(settings #> '{team,person}')), 0)::int
  FROM workspaces)`.as('people');

/** The saved data of the whole copy, whichever workspace asks. */
export class DbBackups extends DbStore implements BackupLog {
  /** When the data was last saved; null before the first time, and in a copy that has held no workspace. */
  async last(): Promise<string | null> {
    const row = await this.db.selectFrom('copy_marks').select(SAVED_AT).executeTakeFirst();
    return row?.at ?? null;
  }

  /** Keep the moment in place of the last, unless that one is later. */
  async keep(at: string): Promise<void> {
    await this.db
      .updateTable('copy_marks')
      .set({ backed_up_at: at })
      .where((mark) => mark.or([mark('backed_up_at', 'is', null), mark('backed_up_at', '<', at)]))
      .execute();
  }

  /** The tasks, payments and people on the teams of every workspace. */
  async counts(): Promise<DataCounts> {
    return await this.db.selectNoFrom([TASKS, PAYMENTS, PEOPLE]).executeTakeFirstOrThrow();
  }
}
