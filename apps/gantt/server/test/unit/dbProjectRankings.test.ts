// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page that ranks the projects said, kept in the database: told of when it differs, and read whatever is there.
 *
 * @remarks
 * The database is a stand-in; the statements on a real one are in `test/integration/projectRankings.test.ts`.
 */
import assert from 'node:assert/strict';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import { DbProjectRankings } from '../../src/infrastructure/database/projectRankings.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** What is asked after the workspace is held, once the keeping answers so. */
async function askedAfter(keeping: UnknownRow[], isWorkspaceKept = true): Promise<string[]> {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('FOR KEY SHARE')) return isWorkspaceKept ? [{ id: 'workspace-1' }] : [];
    return text.includes('INTO project_rankings') ? keeping : [];
  });
  await new DbProjectRankings(db, scopeFor('workspace-1'), 'page').keep({ Harbor: 10 }, 1_798_700_000);
  const kinds = ['INTO project_rankings', 'pg_notify'];
  return asked.slice(1).map(({ text }) => kinds.find((kind) => text.includes(kind)) ?? text);
}

test('a reading that differs is kept and told of; the same one, and one older than what is kept, are told to nobody', async () => {
  const [differs, same, older] = [[{ isChanged: true }], [{ isChanged: false }], []];
  assert.deepEqual(
    [await askedAfter(differs), await askedAfter(same), await askedAfter(older)],
    [['INTO project_rankings', 'pg_notify'], ['INTO project_rankings'], ['INTO project_rankings']],
  );
});

test('without a workspace nothing is kept', async () => {
  assert.deepEqual(await askedAfter([], false), []);
});

test('a kept value that is no ranking ranks nothing, and costs the plan nothing', async () => {
  const read = (ranks: unknown): Promise<unknown> =>
    new DbProjectRankings(
      scriptedDatabase(() => [{ ranking: JSON.stringify(ranks) }]).db,
      scopeFor('workspace-1'),
      'page',
    ).read();
  assert.deepEqual(
    [await read({ Harbor: 10 }), await read({ Harbor: null }), await read(['Harbor'])],
    [{ Harbor: 10 }, {}, {}],
  );
});
