// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in client in the database: one row, the copy's and not a workspace's, its secret sealed with the
 * copy's key.
 *
 * @remarks
 * A change locks the client's row first, then ends the sessions the client before it gave. A session begins under a
 * shared lock of the same row (`signInSessions.ts`), so none begins with a client while it is taken away.
 */
import { sql, type Kysely, type Selectable } from 'kysely';
import type { CopyClients, ErrorReporter } from '../../application/ports.ts';
import type { CopyClient, KeptClient } from '../../application/signInPorts.ts';
import type { Sealer } from '../sealing.ts';
import type { Database } from './schema.ts';
import { SealedStore } from './sealedStore.ts';

/** The one row's key. */
const ONLY = 1;

/** What is read of the client's row. */
type ClientRow = Pick<Selectable<Database['copy_sign_in']>, 'client_id' | 'sealed_secret' | 'audience'>;

/** The copy's own sign-in client, in the database. */
export class DbCopyClients extends SealedStore implements CopyClients {
  readonly #reporter: ErrorReporter;

  /** Over this database, the secret sealed by this sealer; one it cannot open is reported here. */
  constructor(db: Kysely<Database>, sealer: Sealer, reporter: ErrorReporter) {
    super(db, sealer);
    this.#reporter = reporter;
  }

  /** The client kept, its secret still sealed until it is asked for; null when none is. */
  async kept(): Promise<KeptClient | null> {
    const row = await this.db
      .selectFrom('copy_sign_in')
      .select(['client_id', 'sealed_secret', 'audience'])
      .where('id', '=', ONLY)
      .executeTakeFirst();
    return row === undefined ? null : this.#clientOf(row);
  }

  /** The client in its row. */
  #clientOf(row: ClientRow): KeptClient {
    return {
      id: row.client_id,
      audience: row.audience === null ? { kind: 'anyone' } : { kind: 'company', domain: row.audience },
      secret: () => this.#opened(row.sealed_secret),
    };
  }

  /** The secret in its seal; null, reported, when the copy's key does not open it. */
  #opened(sealed: string): string | null {
    try {
      return this.sealer.open(sealed);
    } catch (error: unknown) {
      this.#reporter.report(error, { source: 'sign-in client' });
      return null;
    }
  }

  /** Keep this client in place of the one kept, its secret sealed, saying who set it; another client's sessions end. */
  async keep(client: CopyClient, by: string): Promise<KeptClient> {
    const { audience } = client;
    const row = {
      id: ONLY,
      client_id: client.id,
      sealed_secret: this.sealer.seal(client.secret()),
      audience: audience.kind === 'company' ? audience.domain.toLowerCase() : null,
      set_by: by,
    };
    const changed = { ...row, updated_at: sql<string>`now()` };
    await this.db.transaction().execute(async (trx) => {
      const held = trx.selectFrom('copy_sign_in').select('client_id').where('id', '=', ONLY);
      const before = await held.forUpdate().executeTakeFirst();
      const placed = trx.insertInto('copy_sign_in').values(row);
      await placed.onConflict((on) => on.column('id').doUpdateSet(changed)).execute();
      if (before?.client_id !== client.id) await trx.deleteFrom('sign_in_sessions').execute();
    });
    return this.#clientOf(row);
  }

  /** Keep no client: its row deleted, then every session it gave; whose each address is stays. */
  async remove(): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('copy_sign_in').execute();
      await trx.deleteFrom('sign_in_sessions').execute();
    });
  }
}
