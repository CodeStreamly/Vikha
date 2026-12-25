// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which workspace an agent's credential is of, on a real PostgreSQL: the one that keeps its digest, none for a digest
 * nobody keeps; and the copy's oldest workspace, none in a copy that holds none.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DbAgentWorkspaces } from '../../src/infrastructure/database/agentWorkspaces.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { workspaceStores } from '../../src/infrastructure/database/stores.ts';
import { makeKeySet } from '../agentKeys.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';

test('a key is of the workspace that keeps it, and a copy that holds none has no oldest one', async () => {
  await withMigrated(async (db) => {
    const agents = new DbAgentWorkspaces(db);
    const before = [await agents.oldest(), await agents.of('key', 'd'.repeat(64))];
    const [, lumen] = await twoWorkspaces(db);
    await workspaceStores(db, scopeFor(lumen)).agentKeys.add('d'.repeat(64), makeKeySet());
    const after = [await agents.of('key', 'd'.repeat(64)), await agents.of('key', 'e'.repeat(64))];
    assert.deepEqual(
      [before, after],
      [
        [null, null],
        [lumen, null],
      ],
    );
  });
});
