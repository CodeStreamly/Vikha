// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces in the database: their settings as a validated JSON object, their tokens sealed with the copy's key;
 * and the copy's mark, kept once it has had a workspace and never deleted with one, which names the copy's first.
 */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import type { Workspaces } from '../../application/ports.ts';
import type { WorkspaceEntry } from '../../application/workspacePorts.ts';
import type { TeamToml } from '../../domain/team.ts';
import type { Workspace, WorkspaceDraft, WorkspaceSecrets } from '../../domain/workspace.ts';
import { AddressTakenError } from '../../domain/workspaceAddress.ts';
import { endedWithoutWay } from './agentEnds.ts';
import { changing } from './changes.ts';
import { deleteExample } from './exampleRows.ts';
import { isNone, NO_SECRETS, SECRETS, SETTINGS, settingsText } from './keptWorkspace.ts';
import { isWorkspaceId, overTables, scopeFor } from './queries.ts';
import type { Database } from './schema.ts';
import { SealedStore } from './sealedStore.ts';
import { addressTurn, isAddressFree, madeAddress, moveAddress, takeFormer } from './workspaceAddresses.ts';
import { startWork } from './startingWork.ts';
import { keepLine } from './workspaceLog.ts';
import { holdToDelete } from './workspaceRow.ts';

/**
 * Every table of a workspace's data but the workspaces themselves; the copy's own tables (the migrations, the NBU's
 * rates, the night updates, the queue's, the copy's mark) are not among them.
 */
const WORKSPACE_TABLES = [
  'tasks',
  'project_log',
  'projects',
  'workspace_log',
  'workspace_roles',
  'workspace_role_log',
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

/** A row as read. */
interface Row extends Pick<Workspace, 'id' | 'name' | 'address'> {
  readonly settings: unknown;
  readonly secrets: string | null;
}

/** A key of a workspace's settings and its value. */
type Setting = readonly [key: string, value: unknown];

/** Keep the setting of the workspace, where `when` holds: its id then. */
function settingKept([key, value]: Setting, id: string, when = sql`TRUE`): RawBuilder<unknown> {
  return sql`UPDATE workspaces SET updated_at = now(),
      settings = jsonb_set(settings, ARRAY[${key}::text], ${JSON.stringify(value)}::jsonb)
    WHERE id = ${id}::uuid AND ${when} RETURNING id`;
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

  /** Whether any workspace is kept. */
  async holdsAny(): Promise<boolean> {
    return (await this.db.selectFrom('workspaces').select('id').limit(1).executeTakeFirst()) !== undefined;
  }

  /** Keep the draft as the first workspace and name it in the copy's mark; null when the copy holds any already. */
  keepFirst(draft: WorkspaceDraft, address: string | null = null): Promise<Workspace | null> {
    return this.#inTurn(async (trx) => {
      const held = await trx.selectFrom('workspaces').select('id').executeTakeFirst();
      if (held !== undefined) return null;
      const kept = await this.#keep(trx, draft, address);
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

  /** Whether there is no workspace but this one. */
  async isOnly(id: string): Promise<boolean> {
    const other = await this.db.selectFrom('workspaces').select('id').where('id', '<>', id).limit(1).executeTakeFirst();
    return other === undefined;
  }

  /** Whether no workspace has this address now. */
  isAddressFree(address: string): Promise<boolean> {
    return isAddressFree(this.db, address);
  }

  /** Keep a workspace after the callers before this one, so each sees the last's. */
  #inTurn<T>(keep: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      await addressTurn(trx);
      return await keep(trx);
    });
  }

  /** Keep this email, lower case, as the workspace's owner. */
  async keepOwner(id: string, email: string): Promise<boolean> {
    return await this.#keepIn(id, ['owner', email.toLowerCase()], sql`NOT (settings ? 'owner')`);
  }

  /**
   * Delete the workspace and all its rows, and nothing else: in one statement, so the keys pointing at the workspace are
   * checked once they are gone, and once whoever holds the workspace's row is done.
   */
  async wipe(id: string): Promise<void> {
    const wipeRows = (table: keyof Database): RawBuilder<unknown> =>
      sql`DELETE FROM ${sql.table(table)} WHERE workspace_id = ${id}::uuid`;
    const wiped = overTables(WORKSPACE_TABLES, wipeRows, sql`DELETE FROM workspaces WHERE id = ${id}::uuid`);
    await this.#changing(id, async (trx) => {
      await holdToDelete({ db: trx, scope: scopeFor(id) });
      await wiped.execute(trx);
    });
  }

  /**
   * Keep this team in the workspace, in place of the one it holds.
   *
   * @remarks
   * Whoever has no way into it any more takes the AI clients they let in there out of it, as one who leaves does.
   */
  async keepTeam(id: string, team: TeamToml): Promise<void> {
    await this.#changing(id, (trx) => endedWithoutWay(trx, id, () => settingKept(['team', team], id).execute(trx)));
  }

  /** Keep the day the demo was last caught up to. */
  async keepCaughtUp(id: string, day: string): Promise<void> {
    await this.#keepIn(id, ['caughtUpTo', day]);
  }

  /**
   * Keep the workspace as it is in it, its tokens sealed, and the entry in its history; the rows it names go.
   *
   * @throws AddressTakenError when it moves to an address another workspace has.
   */
  async keepChange(workspace: Workspace, entry: WorkspaceEntry): Promise<void> {
    const { id, name, address, settings, secrets } = workspace;
    await this.#changing(id, async (trx) => {
      await moveAddress(trx, id, address);
      await trx
        .updateTable('workspaces')
        .set({ name, settings: settingsText(settings), secrets: this.#sealed(secrets), updated_at: sql`now()` })
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      const at = { db: trx, scope: scopeFor(id) };
      if (entry.gone !== undefined) await deleteExample(at, entry.gone);
      await keepLine(at, entry);
    });
  }

  /** Write in the workspace, told in the same transaction. */
  #changing<T>(id: string, write: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return changing({ db: this.db, scope: scopeFor(id) }, write);
  }

  /** Keep the value under this key of the workspace's settings, where `when` holds; whether it did. */
  async #keepIn(id: string, setting: Setting, when = sql`TRUE`): Promise<boolean> {
    return (await this.#changing(id, (trx) => settingKept(setting, id, when).execute(trx))).rows.length > 0;
  }

  /** The tokens sealed with the copy's key; null when none is set. */
  #sealed(secrets: WorkspaceSecrets): string | null {
    return isNone(secrets) ? null : this.sealer.seal(JSON.stringify(secrets));
  }

  /**
   * Keep the draft, which no page shows yet, at the address given or made from its name, with the statuses and types
   * every workspace starts with: the workspace kept.
   *
   * @throws AddressTakenError when another workspace has the address: its unique key decides.
   */
  async #keep(trx: Transaction<Database>, draft: WorkspaceDraft, given: string | null): Promise<Workspace> {
    const { name, settings, secrets } = draft;
    const address = given ?? (await madeAddress(trx, name));
    const row = await trx
      .insertInto('workspaces')
      .values({ name, address, settings: settingsText(settings), secrets: this.#sealed(secrets) })
      .onConflict((on) => on.column('address').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (row === undefined) throw new AddressTakenError();
    await takeFormer(trx, address);
    await startWork({ db: trx, scope: scopeFor(row.id) });
    return { id: row.id, address, ...draft };
  }

  /**
   * The workspace's tokens, opened.
   *
   * @throws Error naming the key file when the tokens were sealed with another key; the cause is the sealer's refusal.
   */
  #opened(sealed: string): string {
    try {
      return this.sealer.open(sealed);
    } catch (error: unknown) {
      throw new Error(
        "the workspace's tokens were sealed with another key: put back the copy's key (VIKHA_KEY, or the file at VIKHA_KEY_FILE) it was made with",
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
