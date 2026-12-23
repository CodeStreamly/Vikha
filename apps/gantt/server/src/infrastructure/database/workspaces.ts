// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces in the database: their settings as a validated JSON object, their tokens sealed with the copy's key;
 * and the copy's mark, kept once it has had a workspace and never deleted with one, which names the copy's first.
 */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Workspaces } from '../../application/ports.ts';
import type { WorkspaceEntry } from '../../application/workspacePorts.ts';
import { AI, AUTOMATIONS, PROBLEMS, TRACKER_STATUSES } from '../../common/workspaceSettings.ts';
import type { TeamToml } from '../../domain/team.ts';
import type { Workspace, WorkspaceDraft, WorkspaceSecrets } from '../../domain/workspace.ts';
import { AddressTakenError } from '../../domain/workspaceAddress.ts';
import { TEAM } from '../parse.ts';
import { changing } from './changes.ts';
import { deleteExample } from './exampleRows.ts';
import { isWorkspaceId, overTables, scopeFor } from './queries.ts';
import type { Database } from './schema.ts';
import { SealedStore } from './sealedStore.ts';
import { madeAddress } from './workspaceAddresses.ts';

/** A workspace's settings as kept. */
const SETTINGS = z.object({
  tracker: z.object({
    site: z.string(),
    project: z.string(),
    email: z.string(),
    prioritiesPage: z.string(),
    fields: z.object({ project: z.string(), start: z.string() }).optional(),
    statuses: TRACKER_STATUSES.optional(),
  }),
  timeOff: z.object({ calendarId: z.string() }),
  team: TEAM.optional(),
  origin: z.enum(['environment', 'demo', 'made']).optional(),
  owner: z.string().optional(),
  madeOn: z.iso.date().optional(),
  caughtUpTo: z.iso.date().optional(),
  ai: AI.optional(),
  automations: AUTOMATIONS.optional(),
  matches: z.record(z.string(), z.string().nullable()).optional(),
  problems: PROBLEMS.optional(),
});

/**
 * Every table of a workspace's data but the workspaces themselves; the copy's own tables (the migrations, the NBU's
 * rates, the night updates, the queue's, the copy's mark) are not among them.
 */
const WORKSPACE_TABLES = [
  'project_log',
  'projects',
  'workspace_log',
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
] as const satisfies readonly (keyof Database)[];

/** A workspace's tokens, once opened. */
const SECRETS = z.object({ trackerToken: z.string(), timeOffAddress: z.string() });

/** No tokens at all. */
const NO_SECRETS: WorkspaceSecrets = { trackerToken: '', timeOffAddress: '' };

/** A row as read. */
interface Row extends Pick<Workspace, 'id' | 'name' | 'address'> {
  readonly settings: unknown;
  readonly secrets: string | null;
}

/** The workspaces in the database. */
export class DbWorkspaces extends SealedStore implements Workspaces {
  /** The copy's first workspace, the one its mark names, never one made beside it; null when it holds none. */
  async first(): Promise<Workspace | null> {
    const row = await this.db
      .selectFrom('copy_marks')
      .innerJoin('workspaces', 'workspaces.id', 'copy_marks.first_workspace_id')
      .select(['workspaces.id', 'name', 'address', 'settings', 'secrets'])
      .executeTakeFirst();
    return row === undefined ? null : this.#read(row);
  }

  /** The workspace with this id; null when there is none, or the id is not a workspace's at all. */
  async byId(id: string): Promise<Workspace | null> {
    if (!isWorkspaceId(id)) return null;
    const row = await this.db
      .selectFrom('workspaces')
      .select(['id', 'name', 'address', 'settings', 'secrets'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? null : this.#read(row);
  }

  /** Whether the copy has ever held a workspace: its mark is kept. */
  async hadOne(): Promise<boolean> {
    return (await this.db.selectFrom('copy_marks').select('id').executeTakeFirst()) !== undefined;
  }

  /** Keep the draft as the first workspace and name it in the copy's mark; null when the copy holds any already. */
  keepFirst(draft: WorkspaceDraft): Promise<Workspace | null> {
    return this.#inTurn(async (trx) => {
      const held = await trx.selectFrom('workspaces').select('id').executeTakeFirst();
      if (held !== undefined) return null;
      const kept = await this.#keep(trx, draft, null);
      const named = { first_workspace_id: kept.id };
      const mark = trx.insertInto('copy_marks').values(named);
      await mark.onConflict((on) => on.column('id').doUpdateSet(named)).execute();
      return kept;
    });
  }

  /** Keep the draft beside the copy's workspaces, which marked the copy already: the workspace kept. */
  keepBeside(draft: WorkspaceDraft, address: string | null): Promise<Workspace> {
    return this.#inTurn((trx) => this.#keep(trx, draft, address));
  }

  /** Whether no workspace has this address. */
  async isAddressFree(address: string): Promise<boolean> {
    const query = this.db.selectFrom('workspaces').select('id').where('address', '=', address);
    return (await query.executeTakeFirst()) === undefined;
  }

  /** Keep a workspace after the callers before this one: a transaction-level advisory lock, so each sees the last's. */
  #inTurn<T>(keep: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('workspaces'))`.execute(trx);
      return await keep(trx);
    });
  }

  /** Keep this email, lower case, as the workspace's owner. */
  async keepOwner(id: string, email: string): Promise<boolean> {
    return await this.#keepIn(id, ['owner', email.toLowerCase()], sql`NOT (settings ? 'owner')`);
  }

  /**
   * Delete the workspace and every row of its data, in one statement; another workspace's rows and the copy's mark
   * stay.
   *
   * @remarks
   * Every delete is a part of the one statement, so the keys pointing at the workspace are checked once all its rows
   * are gone.
   */
  async wipe(id: string): Promise<void> {
    const wipeRows = (table: keyof Database): RawBuilder<unknown> =>
      sql`DELETE FROM ${sql.table(table)} WHERE workspace_id = ${id}::uuid`;
    const wiped = overTables(WORKSPACE_TABLES, wipeRows, sql`DELETE FROM workspaces WHERE id = ${id}::uuid`);
    await this.#changing(id, (trx) => wiped.execute(trx));
  }

  /** Keep this team in the workspace, in place of the one it holds. */
  async keepTeam(id: string, team: TeamToml): Promise<void> {
    await this.#keepIn(id, ['team', team]);
  }

  /** Keep the day the demo was last caught up to. */
  async keepCaughtUp(id: string, day: string): Promise<void> {
    await this.#keepIn(id, ['caughtUpTo', day]);
  }

  /** Keep the workspace as it is in it, its tokens sealed, and the entry in its history; the rows it names go. */
  async keepChange(workspace: Workspace, entry: WorkspaceEntry): Promise<void> {
    const { id, name, settings, secrets } = workspace;
    await this.#changing(id, async (trx) => {
      await trx
        .updateTable('workspaces')
        .set({ name, settings: JSON.stringify(settings), secrets: this.#sealed(secrets), updated_at: sql`now()` })
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      const { by, comment, summary, gone } = entry;
      if (gone !== undefined) await deleteExample({ db: trx, scope: scopeFor(id) }, gone);
      await trx
        .insertInto('workspace_log')
        .values({ workspace_id: id, by_person: by, action: 'workspace.edit', summary, comment })
        .execute();
    });
  }

  /** Write in the workspace, told in the same transaction. */
  #changing<T>(id: string, write: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return changing({ db: this.db, scope: scopeFor(id) }, write);
  }

  /** Keep the value under this key of the workspace's settings, where `when` holds; whether it did. */
  async #keepIn(id: string, [key, value]: readonly [string, unknown], when = sql`TRUE`): Promise<boolean> {
    const settings = sql`jsonb_set(settings, ARRAY[${key}::text], ${JSON.stringify(value)}::jsonb)`;
    const update = sql`UPDATE workspaces SET settings = ${settings}, updated_at = now()
      WHERE id = ${id}::uuid AND ${when} RETURNING id`;
    return (await this.#changing(id, (trx) => update.execute(trx))).rows.length > 0;
  }

  /** The tokens sealed with the copy's key; null when none is set. */
  #sealed(secrets: WorkspaceSecrets): string | null {
    const isNone = [secrets.trackerToken, secrets.timeOffAddress].every((secret) => secret === '');
    return isNone ? null : this.sealer.seal(JSON.stringify(secrets));
  }

  /**
   * Keep the draft, which no page shows yet, at the address given or made from its name: the workspace kept.
   *
   * @throws AddressTakenError when another workspace has the address: its unique key decides.
   */
  async #keep(trx: Transaction<Database>, draft: WorkspaceDraft, given: string | null): Promise<Workspace> {
    const { name, settings, secrets } = draft;
    const address = given ?? (await madeAddress(trx, name));
    const row = await trx
      .insertInto('workspaces')
      .values({ name, address, settings: JSON.stringify(settings), secrets: this.#sealed(secrets) })
      .onConflict((on) => on.column('address').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (row === undefined) throw new AddressTakenError();
    return { id: row.id, address, ...draft };
  }

  /**
   * The workspace's tokens, opened.
   *
   * @throws Error naming the key file when the tokens were sealed with another key; the cause is the cipher's error.
   */
  #opened(sealed: string): string {
    try {
      return this.sealer.open(sealed);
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
    return { id: row.id, name: row.name, address: row.address, settings: SETTINGS.parse(row.settings), secrets };
  }
}
