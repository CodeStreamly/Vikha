// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in client in the database: one row, the copy's and not a workspace's, its secret sealed with the
 * copy's key.
 */
import { sql } from 'kysely';
import type { CopyClients } from '../../application/ports.ts';
import type { CopyClient } from '../../application/signInPorts.ts';
import { SealedStore } from './sealedStore.ts';

/** The one row's key. */
const ONLY = 1;

/** The copy's own sign-in client, in the database. */
export class DbCopyClients extends SealedStore implements CopyClients {
  /** The client kept, its secret still sealed until it is asked for; null when none is. */
  async kept(): Promise<CopyClient | null> {
    const row = await this.db
      .selectFrom('copy_sign_in')
      .select(['client_id', 'sealed_secret', 'audience'])
      .where('id', '=', ONLY)
      .executeTakeFirst();
    if (row === undefined) return null;
    return {
      id: row.client_id,
      audience: row.audience === null ? { kind: 'anyone' } : { kind: 'company', domain: row.audience },
      secret: () => this.sealer.open(row.sealed_secret),
    };
  }

  /** Keep this client in place of the one kept, its secret sealed, saying who set it. */
  async keep(client: CopyClient, by: string): Promise<void> {
    const { audience } = client;
    const row = {
      id: ONLY,
      client_id: client.id,
      sealed_secret: this.sealer.seal(client.secret()),
      audience: audience.kind === 'company' ? audience.domain.toLowerCase() : null,
      set_by: by,
    };
    await this.db
      .insertInto('copy_sign_in')
      .values(row)
      .onConflict((on) => on.column('id').doUpdateSet({ ...row, updated_at: sql<string>`now()` }))
      .execute();
  }
}
