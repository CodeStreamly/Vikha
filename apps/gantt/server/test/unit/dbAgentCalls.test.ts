// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a call of an AI client is marked: in the one row of its grant, and only when the moment kept is none or a minute
 * old, which the statement itself asks.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/agentConnections.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

test('a call is marked where none was in the last minute, in one statement', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  const [id, workspace, at] = [randomUUID(), randomUUID(), 1_800_000_000];
  await new DbAgentConnections(db).used({ id, workspace }, at);
  assert.deepEqual(asked, [
    {
      text:
        'UPDATE agent_grants SET last_used_at = to_timestamp($1) WHERE id = $2::uuid AND workspace_id = $3::uuid ' +
        'AND (last_used_at IS NULL OR last_used_at <= to_timestamp($4))',
      values: [at, id, workspace, at - 60],
    },
  ]);
});
