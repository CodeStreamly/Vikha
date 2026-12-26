// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the store of a workspace's AI clients does with the id of a grant: one that is no UUID is no grant's, and the
 * database is not asked.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/agentAccess.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

test('an id that is no UUID disconnects no client and gives none other rights, and the database is not asked', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  const store = new DbAgentAccess(db, scopeFor(randomUUID()));
  const done = [await store.revokeGrant('grant-1'), await store.setRights('grant-1', 'read')];
  assert.deepEqual([done, asked], [[false, false], []]);
});
