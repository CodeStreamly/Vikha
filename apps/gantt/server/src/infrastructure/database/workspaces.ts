// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces in the database: their settings as a validated JSON object, their tokens sealed with the copy's key.
 */
import { sql, type Kysely } from 'kysely';
import type { TaskStatus } from '@vikha/domain';
import { z } from 'zod';
import type { Workspaces } from '../../application/ports.ts';
import type { TeamToml } from '../../domain/team.ts';
import type { Workspace, WorkspaceDraft, WorkspaceSecrets } from '../../domain/workspace.ts';
import { TEAM } from '../parse.ts';
import type { Sealer } from '../sealing.ts';
import { DbStore, type Db } from './queries.ts';
import type { Database } from './schema.ts';

/** Every status the chart knows. */
const TASK_STATUSES = [
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Done',
  'Canceled',
] as const satisfies readonly TaskStatus[];

/** A workspace's settings as kept. */
const SETTINGS = z.object({
  tracker: z.object({
    site: z.string(),
    project: z.string(),
    email: z.string(),
    prioritiesPage: z.string(),
    fields: z.object({ project: z.string(), start: z.string() }).optional(),
    statuses: z.record(z.string(), z.enum(TASK_STATUSES)).optional(),
  }),
  timeOff: z.object({ calendarId: z.string() }),
  team: TEAM.optional(),
});

/** A workspace's tokens, once opened. */
const SECRETS = z.object({ trackerToken: z.string(), timeOffAddress: z.string() });

/** No tokens at all. */
const NO_SECRETS: WorkspaceSecrets = { trackerToken: '', timeOffAddress: '' };

/** A row as read. */
interface Row {
  readonly id: string;
  readonly name: string;
  readonly settings: unknown;
  readonly secrets: string | null;
}

/** The workspaces in the database. */
export class DbWorkspaces extends DbStore implements Workspaces {
  readonly #sealer: Sealer;

  /** Over this database, the tokens sealed by this sealer. */
  constructor(db: Kysely<Database>, sealer: Sealer) {
    super(db);
    this.#sealer = sealer;
  }

  /**
   * The first workspace; when there is none yet, the draft is kept as the first and returned.
   *
   * @remarks
   * Two starts take turns on a transaction-level advisory lock, so the second reads the first's workspace.
   */
  async firstOr(draft: WorkspaceDraft): Promise<Workspace> {
    return await this.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('workspaces'))`.execute(trx);
      const first = await trx
        .selectFrom('workspaces')
        .select(['id', 'name', 'settings', 'secrets'])
        .orderBy('created_at')
        .orderBy('id')
        .executeTakeFirst();
      return first === undefined ? await this.#keep(trx, draft) : this.#read(first);
    });
  }

  /** Keep this team in the workspace, in place of the one it holds. */
  async keepTeam(id: string, team: TeamToml): Promise<void> {
    await this.db
      .updateTable('workspaces')
      .set({
        settings: sql`jsonb_set(settings, '{team}', ${JSON.stringify(team)}::jsonb)`,
        updated_at: sql`now()`,
      })
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  }

  /** Keep the draft; it is the workspace with its new id. */
  async #keep(db: Db, draft: WorkspaceDraft): Promise<Workspace> {
    const sealed = [draft.secrets.trackerToken, draft.secrets.timeOffAddress].every((secret) => secret === '')
      ? null
      : this.#sealer.seal(JSON.stringify(draft.secrets));
    const { id } = await db
      .insertInto('workspaces')
      .values({ name: draft.name, settings: JSON.stringify(draft.settings), secrets: sealed })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id, ...draft };
  }

  /**
   * The workspace's tokens, opened.
   *
   * @throws Error naming the key file when the tokens were sealed with another key; the cause is the cipher's error.
   */
  #opened(sealed: string): string {
    try {
      return this.#sealer.open(sealed);
    } catch (error: unknown) {
      throw new Error(
        "the workspace's tokens were sealed with another key: put back the copy's key file (VIKHA_KEY_FILE) it was made with",
        { cause: error },
      );
    }
  }

  /** The workspace a row holds, its settings validated and its tokens opened. */
  #read(row: Row): Workspace {
    const secrets = row.secrets === null ? NO_SECRETS : SECRETS.parse(JSON.parse(this.#opened(row.secrets)));
    return { id: row.id, name: row.name, settings: SETTINGS.parse(row.settings), secrets };
  }
}
