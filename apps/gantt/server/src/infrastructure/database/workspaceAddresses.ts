// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The address a workspace gets in the database when nobody gave it one: made from its name, free among the kept ones. */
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
