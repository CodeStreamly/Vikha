// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save at the moment its workspace, or the example in it, is deleted, on a real PostgreSQL: both are done, one after
 * the other, and neither is refused for waiting on the other.
 *
 * @remarks
 * Every save of a workspace's data takes the workspace's row first: `test/unit/savesHoldWorkspace.test.ts`.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail, makeLogEntry } from '../factories.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeProjectStep } from '../projects.ts';
import { importedDoc } from '../support.ts';
import { makeKey, makeWorkspaceChanging } from '../workspaces.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';
import { waitingOnLocks } from './waiting.ts';

/** The example's payment and project, as the studio recorded them. */
const GONE = { payments: ['PL-1'], members: [], recorded: { by: 'pm-1', reason: '^Set up$' } };

/** What is done in a workspace of this database. */
type Doing = (db: Kysely<Database>, id: string) => Promise<unknown>;

/** The example deleted, the workspace kept. */
const clearing: Doing = (db, id) =>
  new DbWorkspaces(db, new Sealer(makeKey())).change(
    id,
    makeWorkspaceChanging({}, { by: makeEmail(), comment: '', summary: 'Deleted the example', gone: GONE }),
  );

/** The workspace deleted. */
const wiping: Doing = (db, id) => new DbWorkspaces(db, new Sealer(makeKey())).wipe(id);

/** «Harbor» renamed. */
const renaming: Doing = (db, id) =>
  new DbProjects(db, scopeFor(id)).change({ id: 'harbor', seen: 1 }, () => ({
    project: makeHarbor({ name: 'Pier' }),
    step: makeProjectStep(),
  }));

/** Money said not to have come: the line of its history is the first row it writes. */
const saying: Doing = (db, id) =>
  new DbPayments(db, scopeFor(id)).keepSaid({ id: 'PL-1', seen: 0 }, makeLogEntry('payment.notCome'));

test.each<[string, string, Doing, string, Doing]>([
  ['a project', 'the example', clearing, 'project_log', renaming],
  ['a project', 'the workspace', wiping, 'project_log', renaming],
  ['a payment', 'the example', clearing, 'payment_log', saying],
  ['a payment', 'the workspace', wiping, 'payment_log', saying],
])(
  '%s saved while %s is deleted: both are done, and nothing of it is left',
  async (_what, _gone, remove, history, save) => {
    await withMigrated(async (db) => {
      const [acme] = await twoWorkspaces(db);
      const [payments, projects] = [new DbPayments(db, scopeFor(acme)), new DbProjects(db, scopeFor(acme))];
      await payments.load(importedDoc(), '2026-12-01T10:00');
      await projects.add(() => ({ project: makeHarbor(), step: makeMade('Set up') }), null);
      const { both } = await db.transaction().execute(async (trx) => {
        await sql`LOCK TABLE ${sql.table(history)} IN EXCLUSIVE MODE`.execute(trx);
        const saving = save(db, acme);
        await waitingOnLocks(db, 1);
        const deleting = remove(db, acme);
        await waitingOnLocks(db, 2);
        return { both: Promise.allSettled([saving, deleting]) };
      });
      const ended = (await both).map(({ status }) => status);
      assert.deepEqual(
        [ended, await payments.get('PL-1'), await projects.all()],
        [['fulfilled', 'fulfilled'], null, []],
      );
    });
  },
);
