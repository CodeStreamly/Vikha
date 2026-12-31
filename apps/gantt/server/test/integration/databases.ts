// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Throwaway databases for the tests, on the PostgreSQL TEST_DATABASE_URL names.
 *
 * @remarks
 * scripts/quality.sh gives the local Supabase's PostgreSQL when the variable is not set; any server you may create
 * databases on works. Each test gets a database of its own, dropped afterwards. Without the variable the database
 * tests fail, never skip: the quality run must run them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  sql,
  type Kysely,
  type KyselyPlugin,
  type PluginTransformQueryArgs,
  type PluginTransformResultArgs,
  type QueryResult,
  type RootOperationNode,
  type UnknownRow,
} from 'kysely';
import pg from 'pg';
import { connect, migrate, MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Scope } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** A Kysely plugin that counts the queries the database answers, one per answer. */
class QueryCount implements KyselyPlugin {
  /** How many queries were answered since the count began. */
  answered = 0;

  /** The query as it is: counting changes nothing. */
  transformQuery(args: PluginTransformQueryArgs): RootOperationNode {
    return args.node;
  }

  /** One more query answered, its result as it is. */
  transformResult(args: PluginTransformResultArgs): Promise<QueryResult<UnknownRow>> {
    this.answered += 1;
    return Promise.resolve(args.result);
  }
}

/**
 * How many queries the database answers while the call runs, over the database the call is given.
 *
 * @remarks
 * The call gets the same database with a counting plugin (Kysely calls a plugin's `transformResult` once per executed
 * query, a transaction's and raw SQL's too), so any store built on it is counted with no change to the store.
 */
export async function queriesOf(
  db: Kysely<Database>,
  call: (counted: Kysely<Database>) => Promise<unknown>,
): Promise<number> {
  const count = new QueryCount();
  await call(db.withPlugin(count));
  return count.answered;
}

/** A folder of migrations written for a test, each file by its name and SQL. */
export function folderWith(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), 'vikha-migrations-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  return folder;
}

/** The URL of the server the tests may create databases on. */
function adminUrl(): string {
  const url = process.env['TEST_DATABASE_URL'] ?? '';
  if (url === '') throw new Error('set TEST_DATABASE_URL, or `supabase start --workdir apps/gantt`');
  return url;
}

/** Run one statement as the admin, on the admin's database or on this one. */
async function admin(statement: string, on = adminUrl()): Promise<void> {
  const client = new pg.Client({ connectionString: on });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

/** The URL of the database with this name on the same server. */
function urlOf(name: string): string {
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  return url.toString();
}

/** Run the body against a new, empty database by its URL; the database is dropped afterwards. */
export async function withDatabase<T>(body: (url: string) => Promise<T>): Promise<T> {
  const name = `gantt_test_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  await admin(`CREATE DATABASE ${name}`);
  try {
    return await body(urlOf(name));
  } finally {
    await admin(`DROP DATABASE ${name} WITH (FORCE)`);
  }
}

/**
 * Run the body over a new database, entered as a role with the app's rights; both are dropped afterwards.
 *
 * @remarks
 * The rights `supabase/app-role.sh` and `deploy/compose.yaml` give the app's role: a login, no superuser, and tables
 * of its own in `public` only, so a migration that needs more fails here as it would on a running copy. The role goes
 * after its database, which takes what the role owns with it.
 */
async function withAppRole<T>(body: (url: string) => Promise<T>): Promise<T> {
  const role = `gantt_test_${randomUUID().replaceAll('-', '').slice(0, 12)}_app`;
  const password = randomUUID();
  await admin(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${password}'`);
  try {
    return await withDatabase(async (url) => {
      const target = new URL(url);
      await admin(`GRANT CONNECT ON DATABASE ${target.pathname.slice(1)} TO ${role}`);
      await admin(`GRANT USAGE, CREATE ON SCHEMA public TO ${role}`, url);
      [target.username, target.password] = [role, password];
      return body(target.toString());
    });
  } finally {
    await admin(`DROP ROLE ${role}`);
  }
}

/** Run the body against a new, empty database over the app's role's connection, closed afterwards. */
export function withAppDatabase<T>(body: (db: Kysely<Database>, url: string) => Promise<T>): Promise<T> {
  return withAppRole(async (url) => {
    const db = connect(url);
    try {
      return await body(db, url);
    } finally {
      await db.destroy();
    }
  });
}

/** Run the body against a new database with every migration applied by the app's role, over its connection. */
export function withMigrated<T>(body: (db: Kysely<Database>, url: string) => Promise<T>): Promise<T> {
  return withAppDatabase(async (db, url) => {
    await migrate(db);
    return body(db, url);
  });
}

/**
 * The first workspace in the database by when it was made: the one a test's database holds, for a store made before
 * its id is known.
 */
export const COPY_WORKSPACE: Scope = sql<string>`(SELECT id FROM workspaces ORDER BY created_at LIMIT 1)`;

/** The id of the workspace `COPY_WORKSPACE` finds. */
export async function copyWorkspaceId(db: Kysely<Database>): Promise<string> {
  const { id } = await db.selectFrom('workspaces').select('id').orderBy('created_at').executeTakeFirstOrThrow();
  return id;
}

/**
 * Run the body against a migrated database that holds the workspace Acme, its id handed on.
 *
 * @remarks
 * The database holds one workspace, so the stores over `COPY_WORKSPACE` read and write in it.
 */
export function withWorkspace<T>(body: (db: Kysely<Database>, url: string, id: string) => Promise<T>): Promise<T> {
  return withMigrated(async (db, url) => {
    const { rows } = await sql<{
      id: string;
    }>`insert into workspaces (name, address) values ('Acme', 'acme') returning id::text`.execute(db);
    return body(db, url, rows[0]?.id ?? '');
  });
}

/** Two workspaces in the database, Acme's then Lumen Works', by id. */
export async function twoWorkspaces(db: Kysely<Database>): Promise<[string, string]> {
  const { rows } = await sql<{ id: string }>`insert into workspaces (name, address, created_at, settings)
    select *, ${JSON.stringify(makeWorkspaceSettings())}::jsonb from (values ('Acme', 'acme', timestamptz '2026-12-01'),
      ('Lumen Works', 'lumen-works', '2026-12-02')) as made returning id::text`.execute(db);
  const [acme, lumen] = rows.map((row) => row.id);
  assert.ok(acme !== undefined && lumen !== undefined);
  return [acme, lumen];
}

/** Run the SQL of a file in one transaction over this connection, as the app runs a migration. */
export async function runFile(db: Kysely<Database>, file: string): Promise<void> {
  const text = readFileSync(file, 'utf8');
  await db.transaction().execute(async (trx) => {
    await sql.raw(text).execute(trx);
  });
}

/** The schedules pg-boss keeps in the database at this URL: name, cron and time zone. */
export async function schedulesIn(url: string): Promise<string[][]> {
  const db = connect(url);
  try {
    const { rows } = await sql<{ name: string; cron: string; timezone: string }>`
      SELECT name, cron, timezone FROM schedule ORDER BY name`.execute(db);
    return rows.map((row) => [row.name, row.cron, row.timezone]);
  } finally {
    await db.destroy();
  }
}

/**
 * How many connections other than this check's own the database at this URL still has, once closing ones are gone.
 *
 * @remarks
 * A client's pool resolves its close when its sockets are closed, but each server process leaves
 * `pg_stat_activity` a moment later, as it exits. So the count is read again, the server waiting 50 ms between
 * reads, for up to two seconds; a connection still open after that is one the code under test left open.
 */
export async function othersOn(url: string): Promise<number> {
  const db = connect(url);
  try {
    let others = -1;
    for (let read = 0; others !== 0 && read < 40; read += 1) {
      const { rows } = await sql<{ others: number }>`
        SELECT pg_sleep(${read === 0 ? 0 : 0.05}), count(*)::int AS others FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid()`.execute(db);
      others = rows[0]?.others ?? -1;
    }
    return others;
  } finally {
    await db.destroy();
  }
}

/** Resolves once a caller waits on an advisory lock here, or once `isOver` says the call awaited is over already. */
async function untilLockWaited(db: Kysely<Database>, isOver: () => boolean): Promise<void> {
  if (isOver()) return;
  const { rows } = await sql<{ waiting: boolean }>`
    SELECT exists(SELECT 1 FROM pg_locks JOIN pg_database ON pg_database.oid = pg_locks.database
      WHERE datname = current_database() AND locktype = 'advisory' AND NOT granted) AS waiting`.execute(db);
  if (rows[0]?.waiting !== true) await untilLockWaited(db, isOver);
}

/** A call started beside another transaction: its answer, and whether it waited on a lock that transaction held. */
interface StartedCall<T> {
  readonly done: Promise<T>;
  readonly hasWaited: boolean;
}

/**
 * Starts the call while another transaction holds what `hold` takes, and commits that once the call waits on a lock or is over;
 * the call's answer, wrapped so it is awaited only after the commit.
 */
export async function startedBeside<T>(
  db: Kysely<Database>,
  hold: (trx: Kysely<Database>) => Promise<unknown>,
  call: () => Promise<T>,
): Promise<StartedCall<T>> {
  let isOver = false;
  return await db.transaction().execute(async (trx) => {
    await hold(trx);
    const done = call().finally(() => {
      isOver = true;
    });
    await untilLockWaited(db, () => isOver);
    return { done, hasWaited: !isOver };
  });
}

/** Starts the call while another transaction holds the workspaces' lock and keeps Acme as the copy's first. */
export function whileAcmeIsKept<T>(db: Kysely<Database>, call: () => Promise<T>): Promise<StartedCall<T>> {
  const settings = JSON.stringify(makeWorkspaceSettings());
  const keepAcme = async (trx: Kysely<Database>): Promise<void> => {
    await sql`SELECT pg_advisory_xact_lock(hashtext('workspaces'))`.execute(trx);
    await sql`WITH acme AS (
        INSERT INTO workspaces (name, address, settings) VALUES ('Acme', 'acme', ${settings}::jsonb) RETURNING id)
      INSERT INTO copy_marks (first_workspace_id) SELECT id FROM acme`.execute(trx);
  };
  return startedBeside(db, keepAcme, call);
}

/** The rollbacks' folder, beside the migrations'. */
const ROLLBACKS = join(dirname(MIGRATIONS), 'rollbacks');

/** Run a rollback's SQL in one transaction, as a migration runs. */
export function rollBack(db: Kysely<Database>, file: string): Promise<void> {
  return runFile(db, join(ROLLBACKS, file));
}

/** The rollbacks newer than the given migration, the newest first. */
export function newerThan(version: string): string[] {
  return readdirSync(ROLLBACKS)
    .filter((name) => name.endsWith('.sql') && name > version)
    .sort()
    .reverse();
}

/** Roll back the migration in this file, after every newer one. */
export async function rollBackThrough(db: Kysely<Database>, file: string): Promise<void> {
  for (const one of [...newerThan(file), file]) await rollBack(db, one);
}
