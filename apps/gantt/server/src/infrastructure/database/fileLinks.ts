// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links to a file of the data, in the database: the copy's, found by the digest of a link's secret.
 *
 * @remarks
 * A link is taken by one statement. Of two at once the second waits for the first and looks at the row again, finds it
 * used and is given nothing (PostgreSQL 17, 13.2.1).
 *
 * @security whoever opens a link - one of them is given the file, and a row tells nobody the secret
 */
import { sql, type RawBuilder } from 'kysely';
import type { HistoryLine } from '../../application/agentKeyPorts.ts';
import type { FileLink, FileLinkStore, GivenFile, LinkTimes } from '../../application/fileLinkPorts.ts';
import { DbStore, scopeFor, withinWorkspace } from './queries.ts';
import { keepLine } from './workspaceLog.ts';
import { changingKept } from './workspaceRow.ts';

/** This second since the epoch, as the database's moment. */
function momentOf(seconds: number): RawBuilder<string> {
  return sql<string>`to_timestamp(${seconds})`;
}

/** The links of the whole copy in the database. */
export class DbFileLinks extends DbStore implements FileLinkStore {
  /**
   * Keep a new link, those that ended by now dropped first, but the ones of a file of everything remembered still.
   *
   * @throws RefusedError when the workspace was deleted meanwhile.
   */
  async keep(digest: string, { workspace, of, project, grant, key }: FileLink, times: LinkTimes): Promise<void> {
    await this.db
      .deleteFrom('file_links')
      .where('expires_at', '<=', momentOf(times.now))
      .where((link) => link.or([link('dump_at', 'is', null), link('dump_at', '<=', momentOf(times.remembered))]))
      .execute();
    const asked = { agent_grant_id: grant, key_digest: key };
    const kept = this.db
      .insertInto('file_links')
      .values({ workspace_id: workspace, digest, file_of: of, project, ...asked, expires_at: momentOf(times.until) })
      .execute();
    await withinWorkspace(kept);
  }

  /** Take the link, if nobody did and it has not ended by now. */
  async take(digest: string, now: number): Promise<FileLink | null> {
    const taken = await this.db
      .updateTable('file_links')
      .set({ used_at: momentOf(now), updated_at: sql<string>`now()` })
      .where('digest', '=', digest)
      .where('used_at', 'is', null)
      .where('expires_at', '>', momentOf(now))
      .returning([
        'workspace_id as workspace',
        'file_of as of',
        'project',
        'agent_grant_id as grant',
        'key_digest as key',
      ])
      .executeTakeFirst();
    return taken ?? null;
  }

  /** Keep the line in the workspace's history with the moment of a file of everything, and tell its open pages. */
  async give({ digest, workspace, dumpAt }: GivenFile, line: HistoryLine): Promise<void> {
    const scope = scopeFor(workspace);
    await changingKept({ db: this.db, scope }, async (trx) => {
      await keepLine({ db: trx, scope }, line);
      await trx
        .updateTable('file_links')
        .set({ dump_at: dumpAt, updated_at: sql<string>`now()` })
        .where('digest', '=', digest)
        .execute();
    });
  }

  /** Whether a link gave a file of everything of this moment. */
  async hasGiven(dumpAt: string): Promise<boolean> {
    const given = this.db.selectFrom('file_links').select('digest').where('dump_at', '=', dumpAt).limit(1);
    return (await given.executeTakeFirst()) !== undefined;
  }
}
