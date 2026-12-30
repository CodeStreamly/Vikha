// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's sign-in client on trial in the database: one row beside the client in use (`copyClients.ts`), its secret
 * sealed with the copy's key.
 *
 * @remarks
 * Every save makes the row's `attempt` anew, so what comes late for a client replaced since finds no row to change.
 */
import { sql, type Selectable } from 'kysely';
import type { TrialFailure } from '@vikha/domain';
import type { SignInTrials } from '../../application/ports.ts';
import type { ClientToTry, KeptTrial } from '../../application/signInTrialPorts.ts';
import { ClientStore, ONLY, SET_AT } from './clientStore.ts';
import { momentIn } from './rows.ts';
import type { Database } from './schema.ts';

/** What is read of the row beside when it was set. */
const READ = ['attempt', 'client_id', 'sealed_secret', 'audience', 'set_by', 'failure', 'reason'] as const;

/** When the row last changed, as ISO 8601 in UTC: the moment of its failure once it has one. */
const CHANGED_AT = momentIn<string>('updated_at').as('changed');

/** What a client in use is tried again with: its row there, as one on trial. */
const AGAIN = ['id', 'client_id', 'sealed_secret', 'set_by', 'set_at'] as const;

/** The row as it is read. */
type TrialRow = Pick<Selectable<Database['sign_in_trials']>, (typeof READ)[number]> & {
  readonly at: string;
  readonly changed: string;
};

/** The copy's client on trial, in the database. */
export class DbSignInTrials extends ClientStore implements SignInTrials {
  /** The client in its row. */
  #trialOf(row: TrialRow): KeptTrial {
    return {
      ...{ attempt: row.attempt, id: row.client_id, audience: row.audience },
      set: { by: row.set_by, at: row.at },
      failure: row.failure === null ? null : { kind: row.failure, reason: row.reason, at: row.changed },
      secret: this.openerOf(row.sealed_secret),
    };
  }

  /** Put this client on trial in place of any before it, its secret sealed, as an attempt of its own not tried yet. */
  async keep({ id, audience, secret }: ClientToTry, by: string): Promise<KeptTrial> {
    const row = { client_id: id, sealed_secret: this.sealer.seal(secret), audience, set_by: by };
    const now = sql<string>`now()`;
    const anew = { attempt: sql<string>`gen_random_uuid()`, set_at: now, updated_at: now, failure: null, reason: '' };
    const kept = await this.db
      .insertInto('sign_in_trials')
      .values({ id: ONLY, ...row })
      .onConflict((on) => on.column('id').doUpdateSet({ ...row, ...anew }))
      .returning([...READ, SET_AT, CHANGED_AT])
      .executeTakeFirstOrThrow();
    return this.#trialOf(kept);
  }

  /** The client on trial, the table's one row, its secret still sealed until it is asked for; null when none is. */
  async kept(): Promise<KeptTrial | null> {
    const rows = await this.db
      .selectFrom('sign_in_trials')
      .select([...READ, SET_AT, CHANGED_AT])
      .execute();
    return rows.map((row) => this.#trialOf(row))[0] ?? null;
  }

  /** The client in use copied beside itself in one statement, its seal as it is; null when it is not, or one is on trial. */
  async again(id: string): Promise<KeptTrial | null> {
    const kept = await this.db
      .insertInto('sign_in_trials')
      .columns([...AGAIN, 'audience'])
      .expression((eb) =>
        eb
          .selectFrom('copy_sign_in')
          .select([...AGAIN, sql`case when audience is null then 'anyone' else 'company' end`.as('audience')])
          .where('client_id', '=', id),
      )
      .onConflict((on) => on.column('id').doNothing())
      .returning([...READ, SET_AT, CHANGED_AT])
      .executeTakeFirst();
    return kept === undefined ? null : this.#trialOf(kept);
  }

  /** Keep how this attempt failed; nothing when another is on trial since. */
  async fail(attempt: string, { kind, reason }: TrialFailure): Promise<void> {
    await this.db
      .updateTable('sign_in_trials')
      .set({ failure: kind, reason, updated_at: sql`now()` })
      .where('attempt', '=', attempt)
      .execute();
  }

  /** Keep none on trial. */
  async drop(): Promise<void> {
    await this.db.deleteFrom('sign_in_trials').execute();
  }
}
