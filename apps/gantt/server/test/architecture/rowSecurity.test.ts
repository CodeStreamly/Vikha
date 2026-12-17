// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every table a migration creates in `public` has row level security on: in the same file, or, for a table made
 * before `row_level_security.sql`, in that migration, which turned it on for every table there was.
 *
 * @remarks
 * A table in an exposed schema without row level security is readable and writable by any role with a grant on it
 * (Supabase: Row Level Security). The app's role owns the tables and is not held by policies; `anon` and
 * `authenticated` get none. A table pg-boss makes at run time from a `format()` string (a queue's partition) is not a
 * migration's table and is not counted here.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';

/** The SQL files of the folder, in order. */
const FILES = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort();

/** The migration that turned row level security on for every table made before it. */
const SWEEP = FILES.find((name) => name.endsWith('_row_level_security.sql')) ?? '';

/** A `create table` with a plain name (a `format()` string's `%I` is no name), with or without `public.`. */
const CREATED =
  /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(?!if\b)(?<name>[a-z_][a-z0-9_]*)(?![\w.])/giu;

/** An `alter table ... enable row level security`, with or without `if exists`, `only` and `public.`. */
const ENABLED =
  /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?(?<name>[a-z_][a-z0-9_]*)\s+enable\s+row\s+level\s+security\b/giu;

/** The names one pattern's `name` group finds in a migration's SQL, comments left out. */
function names(sql: string, pattern: RegExp): string[] {
  const code = sql.replace(/--[^\n]*/gu, '');
  return [...code.matchAll(pattern)].map((found) => (found.groups?.['name'] ?? '').toLowerCase());
}

/** The tables a migration creates that neither it nor `covering` (the sweep's SQL, for an older one) turns it on for. */
function withoutRowSecurity(sql: string, covering = ''): string[] {
  const covered = new Set([...names(sql, ENABLED), ...names(covering, ENABLED)]);
  return names(sql, CREATED).filter((name) => !covered.has(name));
}

/** A migration's SQL, read from the folder. */
const read = (file: string): string => readFileSync(join(MIGRATIONS, file), 'utf8');

test('a table created without row level security in its own file is found', () => {
  assert.deepEqual(withoutRowSecurity('create table public.ledgers (id int);'), ['ledgers']);
});

test('a table whose own file turns row level security on passes, in any case and with if exists or only', () => {
  const sql = 'CREATE TABLE Ledgers (id int);\nALTER TABLE IF EXISTS ONLY public.ledgers ENABLE ROW LEVEL SECURITY;';
  assert.deepEqual(withoutRowSecurity(sql), []);
});

test('a commented-out enable does not count', () => {
  const sql = 'create table ledgers (id int);\n-- alter table ledgers enable row level security;';
  assert.deepEqual(withoutRowSecurity(sql), ['ledgers']);
});

test('the sweep covers a table it names and no other', () => {
  const sql = 'create table ledgers (id int);\ncreate table notes (id int);';
  assert.deepEqual(withoutRowSecurity(sql, 'alter table ledgers enable row level security;'), ['notes']);
});

test('a format() string that builds a table name is not a table of the migration', () => {
  const sql = "execute format('create table if not exists public.%I partition of public.queue_stats', name);";
  assert.deepEqual(withoutRowSecurity(sql), []);
});

test('the migration that turns row level security on for every older table is in the folder', () => {
  assert.match(SWEEP, /^\d{14}_row_level_security\.sql$/u);
});

test.each(FILES)('every table %s creates has row level security on', (file) => {
  const covering = SWEEP !== '' && file < SWEEP ? read(SWEEP) : '';
  assert.deepEqual(withoutRowSecurity(read(file), covering), []);
});
