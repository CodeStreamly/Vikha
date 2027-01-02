// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The day each person last came into each workspace (#388), in the database: one row a person in a workspace. */
import { sql } from 'kysely';
import type { Visits } from '../../application/workspacePorts.ts';
import { DbStore, scopeFor, type Db } from './queries.ts';

/** The day the person with this email last came into each of these workspaces, by its id; one with no day is left out. */
export async function lastAmong(
  db: Db,
  workspaces: readonly string[],
  email: string,
): Promise<ReadonlyMap<string, string>> {
  const visits = db.selectFrom('workspace_visits').select(['workspace_id', 'last_on']);
  const days = await visits.where('workspace_id', 'in', workspaces).where('email', '=', email).execute();
  return new Map(days.map((day) => [day.workspace_id, day.last_on]));
}

/** The visits of the copy's workspaces, each query naming the one it is of. */
export class DbVisits extends DbStore implements Visits {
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
