// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces in the database: their settings as a validated JSON object, their tokens sealed with the copy's key;
 * and the copy's mark, kept once it has had a workspace and never deleted with one.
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
  origin: z.enum(['environment', 'demo']).optional(),
  owner: z.string().optional(),
  madeOn: z.iso.date().optional(),
  caughtUpTo: z.iso.date().optional(),
});

/**
 * Every table of a workspace's data, in an order that deletes a row before the rows it points at; the copy's own
 * tables (the migrations, the NBU's rates, the night updates, the queue's, the copy's mark) are not among them.
 */
const WORKSPACE_TABLES = [
  'cost_log',
  'cost_payments',
  'costs',
  'payment_log',
  'receipts',
  'invoices',
  'payments',
  'finance',
  'settings',
  'agent_tokens',
  'agent_codes',
  'agent_grants',
  'agent_clients',
  'agent_key',
  'workspace_members',
  'workspaces',
] as const satisfies readonly (keyof Database)[];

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

  /** The first workspace; null when the copy holds none. */
  async first(): Promise<Workspace | null> {
    const row = await this.db
      .selectFrom('workspaces')
      .select(['id', 'name', 'settings', 'secrets'])
      .orderBy('created_at')
      .orderBy('id')
      .executeTakeFirst();
    return row === undefined ? null : this.#read(row);
  }

  /** Whether the copy has ever held a workspace: its mark is kept. */
  async hadOne(): Promise<boolean> {
    return (await this.db.selectFrom('copy_marks').select('id').executeTakeFirst()) !== undefined;
  }

  /**
   * Keep the draft as the first workspace and mark the copy; null when it holds one already.
   *
   * @remarks
   * Two callers take turns on a transaction-level advisory lock, so the second finds the first's workspace.
   */
  async keepFirst(draft: WorkspaceDraft): Promise<Workspace | null> {
    return await this.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('workspaces'))`.execute(trx);
      const held = await trx.selectFrom('workspaces').select('id').executeTakeFirst();
      if (held !== undefined) return null;
      await trx
        .insertInto('copy_marks')
        .defaultValues()
        .onConflict((on) => on.doNothing())
        .execute();
      return await this.#keep(trx, draft);
    });
  }

  /** Keep this email, lower case, as the workspace's owner. */
  async keepOwner(id: string, email: string): Promise<boolean> {
    const { numUpdatedRows } = await this.db
      .updateTable('workspaces')
      .set({
        settings: sql`jsonb_set(settings, '{owner}', to_jsonb(${email.toLowerCase()}::text))`,
        updated_at: sql`now()`,
      })
      .where('id', '=', id)
      .where(sql<boolean>`NOT (settings ? 'owner')`)
      .executeTakeFirstOrThrow();
    return numUpdatedRows > 0n;
  }

  /** Delete the workspace and every row of its data, in one transaction; the copy's mark stays. */
  async wipe(): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      for (const table of WORKSPACE_TABLES) await trx.deleteFrom(table).execute();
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

  /** Keep the day the demo was last caught up to. */
  async keepCaughtUp(id: string, day: string): Promise<void> {
    await this.db
      .updateTable('workspaces')
      .set({
        settings: sql`jsonb_set(settings, '{caughtUpTo}', to_jsonb(${day}::text))`,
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
