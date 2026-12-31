// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the tests of a store of records ask alike of any of them: what two workspaces hold once one is deleted, and which
 * of the database's own rules refuses a record; and the store of payments with the fixtures' payments file in it.
 */
import assert from 'node:assert/strict';
import type { Kysely } from 'kysely';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { importedDoc } from '../support.ts';
import { makeKey } from '../workspaces.ts';
import { COPY_WORKSPACE } from './databases.ts';

/** The payments of the copy's workspace, the fixtures' payments file loaded on 1 Dec 2026 at 10:00. */
export async function paymentsLoaded(db: Kysely<Database>): Promise<DbPayments> {
  const store = new DbPayments(db, COPY_WORKSPACE);
  await store.load(importedDoc(), '2026-12-01T10:00');
  return store;
}

/** The records one workspace keeps of a kind. */
interface Kept<T> {
  all(): Promise<readonly T[]>;
}

/**
 * Asserts that `theirs` holds nothing until `keep` keeps one there, and that the delete of the workspace of `ours`, by its
 * id, takes all of `ours` and leaves that one.
 */
export async function assertDeleteTakesOurs<T>(
  db: Kysely<Database>,
  id: string,
  { ours, theirs, keep }: { readonly ours: Kept<T>; readonly theirs: Kept<T>; readonly keep: () => Promise<T> },
): Promise<void> {
  const [before, kept] = [await theirs.all(), await keep()];
  await new DbWorkspaces(db, new Sealer(makeKey())).wipe(id);
  assert.deepEqual([before, await ours.all(), await theirs.all()], [[], [], [kept]]);
}

/** The name of the constraint the database refuses this change by, or `kept` when it takes it. */
export async function constraintAgainst(change: () => Promise<unknown>): Promise<string> {
  try {
    await change();
    return 'kept';
  } catch (error: unknown) {
    return /constraint "([^"]+)"/u.exec(String(error))?.[1] ?? String(error);
  }
}
