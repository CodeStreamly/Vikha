// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the stores that keep a secret share: the database, and the copy's key that seals what they write. */
import type { Kysely } from 'kysely';
import type { Sealer } from '../sealing.ts';
import { DbStore } from './queries.ts';
import type { Database } from './schema.ts';

/** A store that keeps secrets, only ever sealed. */
export class SealedStore extends DbStore {
  /** Seals a secret on its way in, opens it on its way out. */
  protected readonly sealer: Sealer;

  /** Over this database, the secrets sealed by this sealer. */
  constructor(db: Kysely<Database>, sealer: Sealer) {
    super(db);
    this.sealer = sealer;
  }
}
