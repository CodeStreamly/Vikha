// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The example of a workspace deleted from a throwaway database, for the tests of what goes with it. */
import type { Kysely } from 'kysely';
import { deleteExample } from '../../src/infrastructure/database/exampleRows.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';

/** Deletes the example of the workspace, one that brought no payment and no member. */
export function clearExample(db: Kysely<Database>, id: string): Promise<void> {
  const gone = { payments: [], members: [], recorded: { by: 'acct-pm', reason: '^Set up$' } };
  return db.transaction().execute((trx) => deleteExample({ db: trx, scope: scopeFor(id) }, gone));
}
