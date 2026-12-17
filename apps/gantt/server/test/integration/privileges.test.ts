// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who may touch what in the migrated database: row level security on, and nothing in `public` open to every role or
 * to Supabase's `anon` and `authenticated`.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { withMigrated } from './databases.ts';

test('every table in public but a queue’s partition has row level security on, and anon and authenticated may touch none', async () => {
  await withMigrated(async (db) => {
    const open = await sql<{ name: string }>`
      select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and ((not c.relrowsecurity and not c.relispartition) or exists (
          select from pg_roles r where r.rolname in ('anon', 'authenticated')
            and has_table_privilege(r.oid, c.oid, 'select, insert, update, delete')))
      order by 1`.execute(db);
    assert.deepEqual(open.rows, []);
  });
});

test('no function or sequence in public is open to anon, authenticated or every role', async () => {
  await withMigrated(async (db) => {
    const open = await sql<{ name: string }>`
      select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and (
        exists (select from pg_roles r where r.rolname in ('anon', 'authenticated')
          and has_function_privilege(r.oid, p.oid, 'execute'))
        or exists (select from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
          where a.grantee = 0 and a.privilege_type = 'EXECUTE'))
      union all
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'S' and exists (
        select from pg_roles r where r.rolname in ('anon', 'authenticated')
          and has_sequence_privilege(r.oid, c.oid, 'usage, select, update'))
      order by 1`.execute(db);
    assert.deepEqual(open.rows, []);
  });
});

test('a function and a sequence the app makes after the migrations are open to no other role', async () => {
  await withMigrated(async (db) => {
    await sql`create function public.later_one() returns int language sql as 'select 1'`.execute(db);
    await sql`create sequence public.later_count`.execute(db);
    const open = await sql<{ grantee: string; privilege: string }>`
      select coalesce(r.rolname, 'public') as grantee, a.privilege_type as privilege
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        left join pg_roles r on r.oid = a.grantee
      where p.proname = 'later_one' and a.grantee <> p.proowner
      union all
      select coalesce(r.rolname, 'public'), a.privilege_type
      from pg_class c, aclexplode(coalesce(c.relacl, acldefault('S', c.relowner))) a
        left join pg_roles r on r.oid = a.grantee
      where c.relname = 'later_count' and a.grantee <> c.relowner`.execute(db);
    assert.deepEqual(open.rows, []);
  });
});
