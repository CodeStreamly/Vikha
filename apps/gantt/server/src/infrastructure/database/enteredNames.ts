// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The names a copy on its own machine was entered by (#379), in the database: one row per name, the copy's own, not a
 * workspace's, so no query names a workspace.
 *
 * @remarks
 * The key and the address are each unique: a name kept by two requests at once, or an address taken, is kept once,
 * and the second request is told nothing was kept (`ON CONFLICT DO NOTHING` without a target, every unique constraint
 * its arbiter).
 */
import type { EnteredNames, KeptName } from '../../application/ports.ts';
import { DbStore } from './queries.ts';

/** The names entered, in the database. */
export class DbEnteredNames extends DbStore implements EnteredNames {
  /** The name kept under this key; null when it was never entered. */
  async byKey(key: string): Promise<KeptName | null> {
    const row = await this.db
      .selectFrom('entered_names')
      .select(['name', 'email'])
      .where('name_key', '=', key)
      .executeTakeFirst();
    return row ?? null;
  }

  /** Keep the name under this key with its address: null, and nothing kept, when the key or the address is taken. */
  async keep(key: string, entered: KeptName): Promise<KeptName | null> {
    const row = await this.db
      .insertInto('entered_names')
      .values({ name_key: key, name: entered.name, email: entered.email.toLowerCase() })
      .onConflict((on) => on.doNothing())
      .returning(['name', 'email'])
      .executeTakeFirst();
    return row ?? null;
  }

  /** Keep the name with this address no more; nothing when none has it. */
  async drop(email: string): Promise<void> {
    await this.db.deleteFrom('entered_names').where('email', '=', email.toLowerCase()).execute();
  }

  /**
   * Every name kept, the last used first; those that never came in after them, the first entered first.
   *
   * @remarks
   * A name was used when its person last came into any workspace on a new day (`visits.ts`): a day keeps the moment of
   * its first visit alone.
   */
  all(): Promise<KeptName[]> {
    return this.db
      .selectFrom('entered_names')
      .select(['name', 'email'])
      .orderBy(
        (names) =>
          names
            .selectFrom('workspace_visits')
            .whereRef('workspace_visits.email', '=', 'entered_names.email')
            .select(({ fn }) =>
              fn.max(fn.coalesce('workspace_visits.updated_at', 'workspace_visits.created_at')).as('used_at'),
            ),
        (order) => order.desc().nullsLast(),
      )
      .orderBy('created_at')
      .orderBy('id')
      .execute();
  }
}
