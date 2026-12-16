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
import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import pg from 'pg';
import { connect, migrate } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';

/** The URL of the server the tests may create databases on. */
function adminUrl(): string {
  const url = process.env['TEST_DATABASE_URL'] ?? '';
  if (url === '') throw new Error('set TEST_DATABASE_URL, or `supabase start --workdir apps/gantt`');
  return url;
}

/** Run one statement as the admin. */
async function admin(statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl() });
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

/** Run the body against a new database with every migration applied, over a connection closed afterwards. */
export function withMigrated<T>(body: (db: Kysely<Database>, url: string) => Promise<T>): Promise<T> {
  return withDatabase(async (url) => {
    const db = connect(url);
    try {
      await migrate(db);
      return await body(db, url);
    } finally {
      await db.destroy();
    }
  });
}
