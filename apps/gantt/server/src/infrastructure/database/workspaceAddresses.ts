// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces' addresses in the database: which workspace has one, and the one a workspace gets when nobody gave it
 * any, made from its name, free among the kept ones.
 */
import type { WorkspaceAddresses } from '../../application/workspacePorts.ts';
import { addressChoice, freeAddress } from '../../domain/workspaceAddress.ts';
import type { Db } from './queries.ts';

/** The address made from the name, with a number after it when another workspace has it; read in one query. */
export async function madeAddress(db: Db, name: string): Promise<string> {
  const choice = addressChoice(name);
  const rows = await db
    .selectFrom('workspaces')
    .select('address')
    .where((eb) => eb.or([eb('address', '=', choice.first), eb('address', 'like', `${choice.stem}-%`)]))
    .execute();
  return freeAddress(choice, new Set(rows.map((row) => row.address)));
}

/** Which workspace has an address, in the database. */
export class DbWorkspaceAddresses implements WorkspaceAddresses {
  readonly #db: Db;

  /** Over this database. */
  constructor(db: Db) {
    this.#db = db;
  }

  /** The id of the workspace with this address; null when none has it. */
  async idAt(address: string): Promise<string | null> {
    const row = await this.#db.selectFrom('workspaces').select('id').where('address', '=', address).executeTakeFirst();
    return row?.id ?? null;
  }
}
