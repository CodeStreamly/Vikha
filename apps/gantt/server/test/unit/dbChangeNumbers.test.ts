// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the database is asked about the number of a workspace's last change: one statement gives the next one and tells,
 * a pull told gives none, and a workspace that changed nothing yet is at none.
 *
 * @remarks
 * What PostgreSQL makes of it is in `test/integration/changeNumbers.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { lastChange, tellChanged, tellEach, tellPulled } from '../../src/infrastructure/database/changes.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** The workspace asked about. */
const SCOPE = scopeFor('workspace-1');

/** Whether each statement the database was asked gives a number, and whether it tells, with its values. */
function numberedAndTold(
  asked: ReturnType<typeof scriptedDatabase>['asked'],
): (readonly [boolean, boolean, unknown])[] {
  return asked.map(({ text, values }) => [
    text.includes('INSERT INTO workspace_changes'),
    text.includes('SELECT pg_notify('),
    values,
  ]);
}

test('a change gets its number and is told of in one statement, so neither is ever kept without the other', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  await tellChanged({ db, scope: SCOPE });
  await db.transaction().execute((trx) => tellEach(trx, ['workspace-2', 'workspace-1']));
  assert.deepEqual(numberedAndTold(asked), [
    [true, true, ['workspace-1', 'vikha_changes']],
    [true, true, [['workspace-2', 'workspace-1'], 'vikha_changes']],
  ]);
});

test('AC2: a pull is told of with no number, since nobody saved anything', async () => {
  const { db, asked } = scriptedDatabase(() => []);
  await tellPulled({ db, scope: SCOPE });
  assert.deepEqual(numberedAndTold(asked), [[false, true, ['vikha_changes', 'workspace-1']]]);
});

test('the last change is the number the workspace keeps, and none where it keeps none yet', async () => {
  const [kept, none] = [scriptedDatabase(() => [{ last: 7 }]), scriptedDatabase(() => [])];
  const numbers = [await lastChange({ db: kept.db, scope: SCOPE }), await lastChange({ db: none.db, scope: SCOPE })];
  assert.deepEqual([numbers, kept.asked[0]?.values], [[7, 0], ['workspace-1']]);
});
