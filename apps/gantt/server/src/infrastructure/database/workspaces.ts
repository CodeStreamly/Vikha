// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces in the database: their settings as a validated JSON object, their tokens sealed with the copy's key;
 * and the copy's mark, kept once it has had a workspace and never deleted with one, which names the copy's first.
 */
import { sql, type RawBuilder, type Transaction } from 'kysely';
import type { Workspaces } from '../../application/ports.ts';
import type { KeptWorkspace, WorkspaceAfter, WorkspaceChanging } from '../../application/workspacePorts.ts';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import type { OwnedWorkspace } from '../../domain/ownerAddresses.ts';
import type { TeamToml } from '../../domain/team.ts';
import type { Workspace, WorkspaceDraft } from '../../domain/workspace.ts';
import { AddressTakenError } from '../../domain/workspaceAddress.ts';
import { endedWithoutWay } from './agentEnds.ts';
import { changing, tellChanged } from './changes.ts';
import { deleteExample } from './exampleRows.ts';
import { settingsText } from './keptWorkspace.ts';
import { isWorkspaceId, scopeFor, type Db } from './queries.ts';
import type { Database } from './schema.ts';
import { KEEPING, keptIn, ownedIn, sealedIn, WORKSPACE_COLUMNS, workspaceIn } from './sealedRow.ts';
import { SealedStore } from './sealedStore.ts';
import { addressTurn, isAddressFree, madeAddress, moveAddress, takeFormer } from './workspaceAddresses.ts';
import { startWork } from './startingWork.ts';
import { keepLine } from './workspaceLog.ts';
import { holdToDelete } from './workspaceRow.ts';
import { wipeRows } from './workspaceWipe.ts';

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
      .select(WORKSPACE_COLUMNS)
      .executeTakeFirst();
    return row === undefined ? null : workspaceIn(this.sealer, row);
  }

  /** The workspace with this id; null when there is none, or the id is not a workspace's at all. */
  async byId(id: string): Promise<Workspace | null> {
    return (await this.asKept(id))?.workspace ?? null;
  }

  /** The same, with the keeping its row is at. */
  asKept(id: string): Promise<KeptWorkspace | null> {
    return this.#kept(this.db, id);
  }

  /** What the workspace with this id is called and whose it is, alone. */
  async owned(id: string): Promise<OwnedWorkspace | null> {
    return isWorkspaceId(id) ? ownedIn(this.db, id) : null;
  }

  /** The keeping the workspace's row is at now, alone. */
  async keepingOf(id: string): Promise<string | null> {
    if (!isWorkspaceId(id)) return null;
    const row = this.db.selectFrom('workspaces').select(KEEPING.as('keeping')).where('id', '=', id);
    return (await row.executeTakeFirst())?.keeping ?? null;
  }

  /** Whether the copy has ever held a workspace: its mark is kept. */
  async hadOne(): Promise<boolean> {
    return (await this.db.selectFrom('copy_marks').select('id').executeTakeFirst()) !== undefined;
  }

  /**
   * Whether the workspace with this id is the first the copy ever held, none deleted before it: it was made at the very
   * moment of the copy's mark, which the transaction that kept both wrote and nothing changes.
   */
  async isFirstEver(id: string): Promise<boolean> {
    const marked = this.db
      .selectFrom('copy_marks')
      .innerJoin('workspaces', 'workspaces.created_at', 'copy_marks.first_workspace_at')
      .select('workspaces.id')
      .where('workspaces.id', '=', id);
    return (await marked.executeTakeFirst()) !== undefined;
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

  /** Delete the workspace and all its rows, and nothing else. */
  async wipe(id: string): Promise<void> {
    await this.#changing(id, (trx) => wipeRows(trx, id));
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

  /**
   * Keep what the change makes of the workspace as its row has it, its tokens sealed, and the line in its history; the
   * rows that line names go.
   *
   * @remarks
   * The row is locked before it is read, and stays so until all of it is kept. In PostgreSQL's usual isolation, READ
   * COMMITTED, a read that waited for another's write gives the row as that write left it (PostgreSQL 17, Transaction
   * Isolation), so a change is never made of anything older. The lock lets the saves in the workspace go on, which hold
   * its key alone: only a change that deletes rows waits for them, and one that moves the address, a key (PostgreSQL 17,
   * Explicit Locking).
   *
   * @throws RefusedError when there is no such workspace any more; AddressTakenError when it moves to an address
   * another workspace has; what the change throws, with nothing written.
   */
  change(id: string, changing: WorkspaceChanging): Promise<WorkspaceAfter> {
    return this.db.transaction().execute(async (trx) => {
      const kept = await this.#kept(trx, id, true);
      if (kept === null) throw new RefusedError(NO_WORKSPACE);
      const changed = changing(kept.workspace);
      if (changed === null) return { ...kept, over: kept.keeping };
      const { workspace, entry } = changed;
      const at = { db: trx, scope: scopeFor(id) };
      if (entry?.gone !== undefined) await holdToDelete(at);
      const keeping = await this.#written(trx, workspace);
      if (entry?.gone !== undefined) await deleteExample(at, entry.gone);
      if (entry !== null) await keepLine(at, entry);
      await tellChanged(at);
      return { workspace, keeping, over: kept.keeping };
    });
  }

  /** The workspace as its row has it, the row held from other changes until the transaction ends when asked; null when there is none. */
  async #kept(db: Db, id: string, isLocked = false): Promise<KeptWorkspace | null> {
    if (!isWorkspaceId(id)) return null;
    const row = db
      .selectFrom('workspaces')
      .select([...WORKSPACE_COLUMNS, KEEPING.as('keeping')])
      .where('id', '=', id);
    const read = await (isLocked ? row.forNoKeyUpdate() : row).executeTakeFirst();
    return read === undefined ? null : keptIn(this.sealer, read);
  }

  /** Write the workspace over its row, moved to its address: the keeping the row is at then. */
  async #written(trx: Transaction<Database>, { id, name, address, ...rest }: Workspace): Promise<string> {
    await moveAddress(trx, id, address);
    const { keeping } = await trx
      .updateTable('workspaces')
      .set({
        name,
        settings: settingsText(rest.settings),
        secrets: sealedIn(this.sealer, rest.secrets),
        updated_at: sql`now()`,
      })
      .where('id', '=', id)
      .returning(KEEPING.as('keeping'))
      .executeTakeFirstOrThrow();
    return keeping;
  }

  /** Write in the workspace, told in the same transaction. */
  #changing<T>(id: string, write: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return changing({ db: this.db, scope: scopeFor(id) }, write);
  }

  /** Keep the value under this key of the workspace's settings, where `when` holds; whether it did. */
  async #keepIn(id: string, setting: Setting, when = sql`TRUE`): Promise<boolean> {
    return (await this.#changing(id, (trx) => settingKept(setting, id, when).execute(trx))).rows.length > 0;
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
      .values({ name, address, settings: settingsText(settings), secrets: sealedIn(this.sealer, secrets) })
      .onConflict((on) => on.column('address').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (row === undefined) throw new AddressTakenError();
    await takeFormer(trx, address);
    await startWork({ db: trx, scope: scopeFor(row.id) });
    return { id: row.id, address, ...draft };
  }
}
