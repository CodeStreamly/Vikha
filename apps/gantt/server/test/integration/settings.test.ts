// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings on a real PostgreSQL: kept with their version, validated, one row only (two saves at once:
 * `conflicts.test.ts`).
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { DbSettings } from '../../src/infrastructure/database/stores.ts';
import { withWorkspace } from './databases.ts';
import { COPY_WORKSPACE } from '../../src/infrastructure/database/queries.ts';

test('settings survive a new connection', async () => {
  await withWorkspace(async (db, url) => {
    const store = new DbSettings(db, COPY_WORKSPACE);
    assert.equal(await store.read(), null);
    await store.keep('{"lang": "en", "blockedLimit": 3}', null);
    const document =
      '{"blockedLimit": 5, "hiddenProjects": ["a", "b-2"], "priorities": {"a": 90}, "people": {"dev-1": {"hours": 120, "rate": 25.5}}}';
    await store.keep(document, 1);
    const again = connect(url);
    const expected: unknown = JSON.parse(document);
    assert.deepEqual(await new DbSettings(again, COPY_WORKSPACE).read(), { settings: expected, version: 2 });
    await again.destroy();
  });
});

test('a bad document keeps nothing', async () => {
  await withWorkspace(async (db) => {
    const store = new DbSettings(db, COPY_WORKSPACE);
    await assert.rejects(store.keep('["not", "a", "document"]', null), /expected record/);
    await assert.rejects(store.keep(JSON.stringify({ big: 'x'.repeat(17 * 1024) }), null), /settings too large/);
    assert.equal(await store.read(), null);
  });
});

test('the schema refuses a second settings row', async () => {
  await withWorkspace(async (db) => {
    await assert.rejects(
      sql`INSERT INTO settings (id, value, workspace_id) VALUES (2, '{}', (SELECT id FROM workspaces))`.execute(db),
      /settings_id_check/,
    );
  });
});
