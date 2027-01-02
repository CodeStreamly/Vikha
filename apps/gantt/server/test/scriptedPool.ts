// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A database that answers from a script through the server's own pool, for what is told when it is lost or busy at one
 * statement: what begins and what ends a transaction are statements here too, which `scriptedDatabase.ts` does not see.
 *
 * @remarks
 * Its connections never break by themselves: a statement fails where the script throws.
 */
import { Kysely, PostgresDialect, type KyselyPlugin, type PostgresPool, type UnknownRow } from 'kysely';
import type { PostgresCursor, PostgresPoolClient, PostgresQueryResult } from 'kysely';
import { tellingAway } from '../src/infrastructure/database/away.ts';
import type { Database } from '../src/infrastructure/database/schema.ts';

/** The rows a statement is answered with, or has changed, by its text on one line, those asked before it and its values. */
type Script = (text: string, before: readonly string[], values: readonly unknown[]) => UnknownRow[];

/** What a statement is answered with, by its text and its values. */
type Answering = <R>(text: string, values: readonly unknown[] | undefined) => Promise<PostgresQueryResult<R>>;

/** The queries of a connection in place of a real one: a cursor is given back as it came, a statement answered so. */
export function queriesOver(answered: Answering): PostgresPoolClient['query'] {
  function query<R>(text: string, values: readonly unknown[]): Promise<PostgresQueryResult<R>>;
  function query<R>(cursor: PostgresCursor<R>): PostgresCursor<R>;
  function query<R>(
    asked: string | PostgresCursor<R>,
    values?: readonly unknown[],
  ): Promise<PostgresQueryResult<R>> | PostgresCursor<R> {
    return typeof asked === 'string' ? answered<R>(asked, values) : asked;
  }
  return query;
}

/** A connection that answers by the script, its rows left for whoever gives them on. */
class ScriptedClient implements PostgresPoolClient {
  readonly asked: string[] = [];
  readonly query = queriesOver((text, values) => this.#answered(text, values));
  readonly #script: Script;
  rows: UnknownRow[] = [];

  /** One that answers so. */
  constructor(script: Script) {
    this.#script = script;
  }

  /** How many rows the script gives, or its failure. */
  #answered<R>(asked: string, values: readonly unknown[] = []): Promise<PostgresQueryResult<R>> {
    const [text, before] = [asked.replaceAll(/\s+/gu, ' '), [...this.asked]];
    this.asked.push(text);
    return Promise.resolve().then(() => {
      this.rows = this.#script(text, before, values);
      return { command: text.startsWith('update') ? 'UPDATE' : 'SELECT', rowCount: this.rows.length, rows: [] };
    });
  }

  /** Nothing is done of it: the one connection is given again. */
  release(): void {
    this.rows = [];
  }
}

/** A database answering by this script over one connection, and each statement it was asked, in order. */
export function scriptedPool(script: Script): { readonly db: Kysely<Database>; readonly asked: readonly string[] } {
  const client = new ScriptedClient(script);
  const pool: PostgresPool = {
    options: {},
    connect: () => Promise.resolve(client),
    end: () => Promise.resolve(),
  };
  const answering: KyselyPlugin = {
    transformQuery: ({ node }) => node,
    transformResult: ({ result }) => Promise.resolve({ ...result, rows: client.rows }),
  };
  const db = new Kysely<Database>({
    dialect: new PostgresDialect({ pool: tellingAway(pool) }),
    plugins: [answering],
  });
  return { db, asked: client.asked };
}
