// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the migrations are found: the nearest folder above the code that holds `supabase/migrations`, so the same
 * code finds them in the repository, in the image (`/app/apps/gantt`) and in a copy of the server made by a tool.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { MIGRATIONS, migrationsAbove } from '../../src/infrastructure/database/connection.ts';

/** A fresh folder with the given folders made inside it. */
function makeTree(...folders: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'vikha-tree-'));
  for (const folder of folders) mkdirSync(join(root, folder), { recursive: true });
  return root;
}

test('the migrations are found in the nearest folder above that holds supabase/migrations', () => {
  const root = makeTree('gantt/supabase/migrations', 'gantt/server/src/infrastructure/database');
  assert.equal(
    migrationsAbove(join(root, 'gantt/server/src/infrastructure/database')),
    join(root, 'gantt/supabase/migrations/'),
  );
});

test('a nearer supabase/migrations wins over one further up', () => {
  const root = makeTree('supabase/migrations', 'gantt/supabase/migrations', 'gantt/server/src');
  assert.equal(migrationsAbove(join(root, 'gantt/server/src')), join(root, 'gantt/supabase/migrations/'));
});

test('the folder the search starts from counts too', () => {
  const root = makeTree('supabase/migrations');
  assert.equal(migrationsAbove(root), join(root, 'supabase/migrations/'));
});

test('no supabase/migrations above the code is said, with where the search started', () => {
  const root = makeTree('server/src');
  assert.throws(
    () => migrationsAbove(join(root, 'server/src')),
    new Error(`No supabase/migrations folder above ${join(root, 'server/src')}`),
  );
});

test("the server's migrations are the ones the Supabase CLI writes for the app", () => {
  assert.match(MIGRATIONS, /\/apps\/gantt\/supabase\/migrations\/$/u);
});
