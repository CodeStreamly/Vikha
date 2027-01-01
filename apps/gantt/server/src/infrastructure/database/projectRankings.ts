// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The priorities of a workspace's projects as last read from the page that ranks them, in the database. */
import { canonical } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { z } from 'zod';
import type { RankingStore } from '../../application/projectRankingPorts.ts';
import { tellChanged } from './changes.ts';
import { WorkspaceStore, type Scope } from './queries.ts';
import type { Database } from './schema.ts';
import { holdWorkspace } from './workspaceRow.ts';

/** Project name to priority; a kept value that is no such record ranks nothing until the page is read again. */
const RANKS = z.record(z.string(), z.number()).catch({});

/** The priorities one page gave the projects of a workspace. */
export class DbProjectRankings extends WorkspaceStore implements RankingStore {
  readonly #page: string;

  /** Of this workspace, as the page at this address ranks them: what another page said before is not read. */
  constructor(db: Kysely<Database>, scope: Scope, page: string) {
    super(db, scope);
    this.#page = page;
  }

  /** As last read from the page by any server; none before that. */
  async read(): Promise<Readonly<Record<string, number>>> {
    const row = await this.db
      .selectFrom('project_rankings')
      .select('ranking')
      .where('workspace_id', '=', this.scope)
      .where('page', '=', this.#page)
      .executeTakeFirst();
    return row === undefined ? {} : RANKS.parse(JSON.parse(row.ranking));
  }

  /**
   * Keep them as read at that moment in place of those before, and tell of the change when they differ; nothing when a
   * later reading was kept already.
   *
   * @remarks
   * Two servers that read the page at once take turns on the row, and the slower one does not bring the older order back.
   * `updated_at` moves only with what the page said, and `now()` is the start of the transaction (PostgreSQL 17, 9.9.5),
   * so it says whether this one changed it.
   *
   * In a copy that holds no workspace, or when it was deleted meanwhile, nothing is kept: there is nobody to draw them
   * for.
   */
  keep(ranks: Readonly<Record<string, number>>, moment: number): Promise<void> {
    return this.db.transaction().execute(async (trx) => {
      const at = this.in(trx);
      if (!(await holdWorkspace(at))) return;
      const { rows } = await sql<{ isChanged: boolean }>`
        INSERT INTO project_rankings AS kept (workspace_id, page, ranking, read_moment)
          VALUES (${this.scope}, ${this.#page}, ${canonical(ranks)}, to_timestamp(${moment}))
        ON CONFLICT (workspace_id) DO UPDATE SET page = EXCLUDED.page, ranking = EXCLUDED.ranking,
          read_moment = EXCLUDED.read_moment, updated_at = CASE WHEN (kept.page, kept.ranking)
            = (EXCLUDED.page, EXCLUDED.ranking) THEN kept.updated_at ELSE now() END
          WHERE kept.read_moment <= EXCLUDED.read_moment
        RETURNING coalesce(kept.updated_at, kept.created_at) = now() AS "isChanged"`.execute(trx);
      if (rows[0]?.isChanged === true) await tellChanged(at);
    });
  }
}
