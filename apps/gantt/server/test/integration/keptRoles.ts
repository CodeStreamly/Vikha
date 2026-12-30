// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A role a workspace keeps, written straight into its row, as a newer version may have left it. */
import type { Role } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { changing } from '../../src/infrastructure/database/changes.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';

/** Keep the role in the workspace, telling whoever follows it; what it opens may be anything, as a newer version writes. */
export async function keepRole(
  db: Kysely<Database>,
  workspace: string,
  { id, name, can, client, from }: Omit<Role, 'can'> & { readonly can: Readonly<Record<string, unknown>> },
): Promise<void> {
  const row = { workspace_id: workspace, key: id, name, can: JSON.stringify(can), made_from: from ?? null };
  await changing({ db, scope: scopeFor(workspace) }, async (trx) => {
    await trx
      .insertInto('workspace_roles')
      .values({ ...row, is_client: client === true })
      .execute();
  });
}
