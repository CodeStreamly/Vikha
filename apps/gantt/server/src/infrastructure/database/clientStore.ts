// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the stores of the copy's two sign-in clients share: one row each, a sealed secret, and when it was set. */
import { sql, type Kysely, type RawBuilder } from 'kysely';
import type { ErrorReporter } from '../../application/ports.ts';
import type { Sealer } from '../sealing.ts';
import type { Database } from './schema.ts';
import { SealedStore } from './sealedStore.ts';

/** The one row's key. */
export const ONLY = 1;

/** The moment in this column, as ISO 8601 in UTC; null where the column is. */
export function momentIn<T extends string | null>(column: string): RawBuilder<T> {
  return sql<T>`to_char(${sql.ref(column)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
}

/** When the client was set, as ISO 8601 in UTC. */
export const SET_AT = momentIn<string>('set_at').as('at');

/** A store of one sign-in client. */
export class ClientStore extends SealedStore {
  readonly #reporter: ErrorReporter;

  /** Over this database, the secret sealed by this sealer; one it cannot open is reported here. */
  constructor(db: Kysely<Database>, sealer: Sealer, reporter: ErrorReporter) {
    super(db, sealer);
    this.#reporter = reporter;
  }

  /**
   * What opens the secret in this seal at each call: null when the copy's key does not, which is reported the first time
   * only, since every use of the client asks for its secret.
   */
  protected openerOf(sealed: string): () => string | null {
    let isReported = false;
    return () => {
      try {
        return this.sealer.open(sealed);
      } catch (error: unknown) {
        if (!isReported) this.#reporter.report(error, { source: 'sign-in client' });
        isReported = true;
        return null;
      }
    };
  }
}
