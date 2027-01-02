// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces' addresses in the database: which workspace has one now or had it before, the one a workspace gets when
 * nobody gave it any, made from its name, and a workspace moved to another (#387).
 *
 * @remarks
 * An address a workspace left leads to it until another workspace takes it: the one that has an address now always
 * comes before one that had it. Every address is given in one turn ({@link addressTurn}), so what is read free is still
 * free when it is written.
 */
import { sql, type Transaction } from 'kysely';
import type { WorkspaceAddresses } from '../../application/workspacePorts.ts';
import { addressChoice, AddressTakenError, freeAddress } from '../../domain/workspaceAddress.ts';
import { scopeFor, type Db } from './queries.ts';
import type { Database } from './schema.ts';
import { holdToDelete } from './workspaceRow.ts';

/** Wait for the transactions giving a workspace its address before this one: an advisory lock held until it ends. */
export async function addressTurn(trx: Transaction<Database>): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('workspaces'))`.execute(trx);
}

/** The id of the workspace that has the address now; undefined when none does. */
async function holderOf(db: Db, address: string): Promise<string | undefined> {
  return (await db.selectFrom('workspaces').select('id').where('address', '=', address).executeTakeFirst())?.id;
}

/** Whether no workspace has the address now; one that had it before does not keep it. */
export async function isAddressFree(db: Db, address: string): Promise<boolean> {
  return (await holderOf(db, address)) === undefined;
}

/**
 * The address made from the name, with a number after it when another workspace has it, or had it before.
 *
 * @remarks
 * Only a person's own choice takes an old link away. Read in one query.
 */
export async function madeAddress(db: Db, name: string): Promise<string> {
  const { first, stem } = addressChoice(name);
  const { rows } = await sql<{ address: string }>`SELECT address FROM
    (SELECT address FROM workspaces UNION ALL SELECT address FROM workspace_former_addresses) AS given
    WHERE address = ${first} OR address LIKE ${`${stem}-%`}`.execute(db);
  return freeAddress({ first, stem }, new Set(rows.map((row) => row.address)));
}

/** The address leads to no workspace that left it any more: one has it now. */
export async function takeFormer(trx: Transaction<Database>, address: string): Promise<void> {
  await trx.deleteFrom('workspace_former_addresses').where('address', '=', address).execute();
}

/**
 * Give the workspace this address, where it has another: the one it leaves leads to it from then on.
 *
 * @remarks
 * The saves in the workspace are waited for before the turn is taken: the address is a key, so the write of it waits for
 * them, and whoever waits with the turn taken holds up every workspace that is made or moved meanwhile.
 *
 * @throws AddressTakenError when another workspace has it.
 */
export async function moveAddress(trx: Transaction<Database>, id: string, address: string): Promise<void> {
  const held = await trx.selectFrom('workspaces').select('address').where('id', '=', id).executeTakeFirstOrThrow();
  if (held.address === address) return;
  await holdToDelete({ db: trx, scope: scopeFor(id) });
  await addressTurn(trx);
  if (!(await isAddressFree(trx, address))) throw new AddressTakenError();
  await takeFormer(trx, address);
  await trx.updateTable('workspaces').set({ address }).where('id', '=', id).execute();
  await trx.insertInto('workspace_former_addresses').values({ workspace_id: id, address: held.address }).execute();
}

/** Which workspace an address leads to, in the database. */
export class DbWorkspaceAddresses implements WorkspaceAddresses {
  readonly #db: Db;

  /** Over this database. */
  constructor(db: Db) {
    this.#db = db;
  }

  /** The id of the workspace with this address, else of the one that had it before; null when none has or had it. */
  async idAt(address: string): Promise<string | null> {
    const holder = await holderOf(this.#db, address);
    if (holder !== undefined) return holder;
    const former = this.#db.selectFrom('workspace_former_addresses').select('workspace_id');
    return (await former.where('address', '=', address).executeTakeFirst())?.workspace_id ?? null;
  }

  /** The id of the workspace anybody came into last, else of the oldest; null when the copy holds none. */
  async enteredLast(): Promise<string | null> {
    const entered = await this.#db
      .selectFrom('workspace_visits')
      .select('workspace_id')
      .orderBy(({ fn }) => fn.coalesce('updated_at', 'created_at'), 'desc')
      .limit(1)
      .executeTakeFirst();
    if (entered !== undefined) return entered.workspace_id;
    const workspaces = this.#db.selectFrom('workspaces').select('id').orderBy('created_at').orderBy('id');
    return (await workspaces.limit(1).executeTakeFirst())?.id ?? null;
  }
}
