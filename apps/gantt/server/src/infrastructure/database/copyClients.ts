// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in client in use, in the database: one row, the copy's and not a workspace's, its secret sealed
 * with the copy's key.
 *
 * @remarks
 * A change locks the client's row first, then ends the sessions the client before it gave. A session begins under a
 * shared lock of the same row (`signInSessions.ts`), so none begins with a client while it is taken away. A client
 * comes into use only from the trial it passed (`signInTrials.ts`): its row there is deleted and its seal, as it is,
 * kept here, both or neither.
 */
import { sql, type Selectable, type Transaction } from 'kysely';
import type { CopyClients } from '../../application/ports.ts';
import type { ClientInUse, PassingAccount } from '../../application/signInTrialPorts.ts';
import { ClientStore, ONLY, SET_AT } from './clientStore.ts';
import type { Database } from './schema.ts';

/** What is read of the client's row beside when it was set. */
const READ = ['client_id', 'sealed_secret', 'audience', 'set_by', 'tested_name', 'tested_email'] as const;

/** When its trial passed, as ISO 8601 in UTC; null when none did. */
const TESTED_AT = sql<string | null>`to_char(tested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`.as('passed');

/** The client's row as it is read. */
type ClientRow = Pick<Selectable<Database['copy_sign_in']>, (typeof READ)[number]> & {
  readonly at: string;
  readonly passed: string | null;
};

/** The trial this account passed, taken off trial. */
type PassedRow = Pick<
  Selectable<Database['sign_in_trials']>,
  'client_id' | 'sealed_secret' | 'audience' | 'set_by' | 'set_at'
>;

/** Who passed the client's trial, when somebody did. */
function testedOf({ tested_name: name, tested_email: email, passed: at }: ClientRow): ClientInUse['tested'] {
  return name === null || email === null || at === null ? null : { name, email, at };
}

/**
 * The company the client is closed to: the one of the account that passed; null for anyone's.
 *
 * @throws RangeError when only a company's accounts may sign in and the account is of none.
 */
function companyOf({ audience }: PassedRow, { domain }: PassingAccount): string | null {
  if (audience === 'anyone') return null;
  if (domain === null) throw new RangeError('a client for a company is passed by an account of none');
  return domain.toLowerCase();
}

/** The copy's own sign-in client in use, in the database. */
export class DbCopyClients extends ClientStore implements CopyClients {
  /** The client in use, its secret still sealed until it is asked for; null when none is. */
  async kept(): Promise<ClientInUse | null> {
    const row = await this.db
      .selectFrom('copy_sign_in')
      .select([...READ, SET_AT, TESTED_AT])
      .where('id', '=', ONLY)
      .executeTakeFirst();
    return row === undefined ? null : this.#clientOf(row);
  }

  /** The client in its row. */
  #clientOf(row: ClientRow): ClientInUse {
    return {
      id: row.client_id,
      audience: row.audience === null ? { kind: 'anyone' } : { kind: 'company', domain: row.audience },
      set: { by: row.set_by, at: row.at },
      tested: testedOf(row),
      secret: () => this.opened(row.sealed_secret),
    };
  }

  /** This trial's client taken into use, with who passed it; another client's sessions end; null when it is gone. */
  async keep(attempt: string, by: PassingAccount): Promise<ClientInUse | null> {
    const kept = await this.db.transaction().execute(async (trx) => {
      const held = trx.selectFrom('copy_sign_in').select('client_id').where('id', '=', ONLY);
      const before = await held.forUpdate().executeTakeFirst();
      const passed = await trx
        .deleteFrom('sign_in_trials')
        .where('attempt', '=', attempt)
        .returning(['client_id', 'sealed_secret', 'audience', 'set_by', 'set_at'])
        .executeTakeFirst();
      if (passed === undefined) return null;
      if (before?.client_id !== passed.client_id) await trx.deleteFrom('sign_in_sessions').execute();
      return this.#placed(trx, passed, by);
    });
    return kept === null ? null : this.#clientOf(kept);
  }

  /** The client that passed written as the one in use. */
  #placed(trx: Transaction<Database>, passed: PassedRow, by: PassingAccount): Promise<ClientRow> {
    const now = sql<string>`now()`;
    const tested = { tested_name: by.name, tested_email: by.email.toLowerCase(), tested_at: now };
    const row = { ...passed, audience: companyOf(passed, by), ...tested };
    return trx
      .insertInto('copy_sign_in')
      .values({ id: ONLY, ...row })
      .onConflict((on) => on.column('id').doUpdateSet({ ...row, updated_at: now }))
      .returning([...READ, SET_AT, TESTED_AT])
      .executeTakeFirstOrThrow();
  }

  /** Keep no client, on trial neither: its row deleted, then every session it gave; whose each address is stays. */
  async remove(): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('copy_sign_in').execute();
      await trx.deleteFrom('sign_in_trials').execute();
      await trx.deleteFrom('sign_in_sessions').execute();
    });
  }
}
