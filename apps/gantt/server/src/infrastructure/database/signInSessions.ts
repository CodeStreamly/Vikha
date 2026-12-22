// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sessions of a copy that signs its people in itself, and the account each address belongs to: the copy's, not a
 * workspace's, so no query names a workspace.
 *
 * @remarks
 * An address belongs to the first account that came with it, by the database's own unique constraint, so of two
 * accounts coming with one address at once only one gets in. An account whose address changed takes the new one, in its
 * other sessions too, and its old address is free. A session begins only while the client that gives it is the one
 * kept: the client's row is held by a shared lock until the session is in, so whoever replaces or removes the client
 * waits, and then ends that session with the others.
 */
import { sql, type RawBuilder } from 'kysely';
import type { SignInSessions } from '../../application/ports.ts';
import type { BegunSession, Beginning, OwnSession } from '../../application/signInPorts.ts';
import { DbStore } from './queries.ts';

/** This second since the epoch, as the database's moment. */
function momentOf(seconds: number): RawBuilder<string> {
  return sql<string>`to_timestamp(${seconds})`;
}

/** Whether the database refused an account for coming with an address another one has. */
function isAnothersAddress(error: unknown): boolean {
  return error instanceof Error && 'constraint' in error && error.constraint === 'sign_in_accounts_email_key';
}

/** The sessions and accounts, in the database. */
export class DbSignInSessions extends DbStore implements SignInSessions {
  /** The account this address is known as, whatever its case; null when it is nobody's yet. */
  async accountWith(email: string): Promise<string | null> {
    const row = await this.db
      .selectFrom('sign_in_accounts')
      .select('sub')
      .where('email', '=', email.toLowerCase())
      .executeTakeFirst();
    return row?.sub ?? null;
  }

  /** Keep the session, those ended by `now` dropped, unless its address is another account's or its client is not the one kept now. */
  async begin(digest: string, session: BegunSession, now: number): Promise<Beginning> {
    try {
      return (await this.#keep(digest, session, now)) ? 'begun' : 'client gone';
    } catch (error: unknown) {
      if (isAnothersAddress(error)) return 'address of another account';
      throw error;
    }
  }

  /** The account with its address, then the session, in one transaction; false when the client is not the one kept. */
  async #keep(digest: string, { person, endsAt, client }: BegunSession, now: number): Promise<boolean> {
    const account = { sub: person.id, email: person.email.toLowerCase() };
    const named = { name: person.name, photo: person.picture, hd: person.domain };
    return this.db.transaction().execute(async (trx) => {
      const giving = trx.selectFrom('copy_sign_in').select('id').where('client_id', '=', client);
      if ((await giving.forShare().executeTakeFirst()) === undefined) return false;
      await trx.deleteFrom('sign_in_sessions').where('expires_at', '<=', momentOf(now)).execute();
      await trx
        .insertInto('sign_in_accounts')
        .values(account)
        .onConflict((on) => on.column('sub').doUpdateSet({ email: account.email, updated_at: sql<string>`now()` }))
        .execute();
      await trx.updateTable('sign_in_sessions').set({ email: account.email }).where('sub', '=', account.sub).execute();
      await trx
        .insertInto('sign_in_sessions')
        .values({ token_hash: digest, ...account, ...named, expires_at: momentOf(endsAt) })
        .execute();
      return true;
    });
  }

  /** The session with this digest; null when none is kept or it ended by `now`. */
  async live(digest: string, now: number): Promise<OwnSession | null> {
    const row = await this.db
      .selectFrom('sign_in_sessions')
      .select([
        'sub',
        'email',
        'name',
        'photo',
        'hd',
        sql<number>`extract(epoch from expires_at)::float8`.as('ends_at'),
      ])
      .where('token_hash', '=', digest)
      .where('expires_at', '>', momentOf(now))
      .executeTakeFirst();
    if (row === undefined) return null;
    const person = { id: row.sub, email: row.email, name: row.name, picture: row.photo, domain: row.hd };
    return { person, endsAt: row.ends_at };
  }

  /** Let the session end at `endsAt` instead; false when none is kept or it ended by `now`. */
  async extend(digest: string, endsAt: number, now: number): Promise<boolean> {
    const extended = await this.db
      .updateTable('sign_in_sessions')
      .set({ expires_at: momentOf(endsAt) })
      .where('token_hash', '=', digest)
      .where('expires_at', '>', momentOf(now))
      .returning('id')
      .executeTakeFirst();
    return extended !== undefined;
  }

  /** End the session: its row is deleted, so its token opens nothing at the very next request. */
  async end(digest: string): Promise<void> {
    await this.db.deleteFrom('sign_in_sessions').where('token_hash', '=', digest).execute();
  }
}
