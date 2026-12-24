// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The day each person last came into each workspace (#388), in the database: one row a person in a workspace. */
import { sql } from 'kysely';
import type { Visits } from '../../application/workspacePorts.ts';
import { DbStore, scopeFor } from './queries.ts';

/** The visits of the copy's workspaces, each query naming the one it is of. */
export class DbVisits extends DbStore implements Visits {
  /** The day the person last came into this workspace; null when none is kept. */
  async lastOf(workspace: string, email: string): Promise<string | null> {
    const visits = this.db.selectFrom('workspace_visits').where('workspace_id', '=', scopeFor(workspace));
    const last = await visits.where('email', '=', email).select('last_on').executeTakeFirst();
    return last?.last_on ?? null;
  }

  /** Keep that the person came into this workspace on this day, once a day whatever the number of times. */
  async keep(workspace: string, email: string, day: string): Promise<void> {
    await this.db
      .insertInto('workspace_visits')
      .values({ workspace_id: scopeFor(workspace), email, last_on: day })
      .onConflict((on) =>
        on
          .columns(['workspace_id', 'email'])
          .doUpdateSet({ last_on: day, updated_at: sql<string>`now()` })
          .where('workspace_visits.last_on', '<>', day),
      )
      .execute();
  }
}
