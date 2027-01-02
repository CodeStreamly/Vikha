// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each migration's rollback, on a real PostgreSQL as the app's role: the migrations go one by one, and after each its
 * rollback brings the schema back to what it was before it and the migration, run again, to what it was after it.
 *
 * @remarks
 * The schema is read from `pg_catalog`: tables and their columns, constraints, indexes, policies, functions, types,
 * row level security and every privilege, the default ones included.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { migrate } from '../../src/infrastructure/database/migrating.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { folderWith } from '../migrationFolders.ts';
import { runFile, withAppDatabase } from './databases.ts';

/** The rollbacks' folder, beside the migrations'. */
const ROLLBACKS = join(dirname(MIGRATIONS), 'rollbacks');

/** The migrations' file names, in order. */
const FILES = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort();

/** Every fact of the schema in `public` as one line each, sorted. */
async function schemaOf(db: Kysely<Database>): Promise<string[]> {
  const { rows } = await sql<{ line: string }>`
    select concat_ws(' ', 'column', c.relname, c.relkind, c.relrowsecurity, a.attname,
        format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid)) as line
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
      where n.nspname = 'public' and c.relkind in ('r', 'p')
    union all
    select concat_ws(' ', 'constraint', conrelid::regclass, conname, pg_get_constraintdef(oid))
      from pg_constraint where connamespace = 'public'::regnamespace
    union all
    select concat_ws(' ', 'index', indexdef) from pg_indexes where schemaname = 'public'
    union all
    select concat_ws(' ', 'policy', tablename, policyname, cmd, qual, with_check) from pg_policies
      where schemaname = 'public'
    union all
    select concat_ws(' ', 'function', proname, pg_get_function_identity_arguments(oid), md5(prosrc))
      from pg_proc where pronamespace = 'public'::regnamespace
    union all
    select concat_ws(' ', 'type', t.typname, e.enumlabel) from pg_type t
      join pg_enum e on e.enumtypid = t.oid where t.typnamespace = 'public'::regnamespace
    union all
    select concat_ws(' ', 'grant', c.relname, coalesce(r.rolname, 'public'), x.privilege_type)
      from pg_class c, aclexplode(coalesce(c.relacl, acldefault(case c.relkind when 'S' then 's' else 'r' end::"char",
          c.relowner))) x left join pg_roles r on r.oid = x.grantee
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'S')
    union all
    select concat_ws(' ', 'grant', p.proname, coalesce(r.rolname, 'public'), x.privilege_type)
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
        left join pg_roles r on r.oid = x.grantee
      where p.pronamespace = 'public'::regnamespace
    union all
    select concat_ws(' ', 'default', d.defaclobjtype, d.defaclnamespace <> 0, coalesce(r.rolname, 'public'),
        x.privilege_type)
      from pg_default_acl d, aclexplode(d.defaclacl) x left join pg_roles r on r.oid = x.grantee
      where d.defaclrole = (select oid from pg_roles where rolname = current_user)
    order by 1`.execute(db);
  return rows.map((row) => row.line);
}

/** The lines one schema has and the other has not, each marked with the side that has it. */
function differences(expected: readonly string[], actual: readonly string[]): string[] {
  const missing = expected.filter((line) => !actual.includes(line)).map((line) => `- ${line}`);
  return [...missing, ...actual.filter((line) => !expected.includes(line)).map((line) => `+ ${line}`)];
}

test('each rollback brings the schema back to before its migration, and the migration runs again', async () => {
  await withAppDatabase(async (db) => {
    await migrate(db, folderWith({ '20260101000000_nothing.sql': 'SELECT 1' }));
    const wrong: { file: string; step: string; lines: string[] }[] = [];
    for (const file of FILES) {
      const before = await schemaOf(db);
      await runFile(db, join(MIGRATIONS, file));
      const after = await schemaOf(db);
      await runFile(db, join(ROLLBACKS, file));
      wrong.push({ file, step: 'rollback', lines: differences(before, await schemaOf(db)) });
      await runFile(db, join(MIGRATIONS, file));
      wrong.push({ file, step: 'again', lines: differences(after, await schemaOf(db)) });
    }
    assert.deepEqual(
      wrong.filter((entry) => entry.lines.length > 0),
      [],
    );
  });
}, 120_000);
