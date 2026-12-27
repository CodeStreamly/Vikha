// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every row names its workspace and each workspace keys its own (#244, stage 2b-ii), on a real PostgreSQL as the
 * app's role: two workspaces each keep a payment and a procurement under the same ids, and their own settings; a copy
 * that holds no workspace writes nothing; the migration keeps the rows of a copy upgraded with its workspace and stops
 * in one that holds none; its way back stops while two workspaces hold the same id; the agent-key command says why it
 * keeps no key without one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { CostAction } from '@vikha/domain';
import { main } from '../../src/commands.ts';
import { workChanged } from '../../src/domain/changingWork.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { workspaceStores } from '../../src/infrastructure/database/stores.ts';
import { makeEmail, makeLogEntry, makeReceipt, makeRegistration, makeStoredTool, makeWorld } from '../factories.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeKnown, makeProjectStep } from '../projects.ts';
import { folder } from '../serving.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { makeMoving, makeStatusAdded } from '../work.ts';
import {
  COPY_WORKSPACE,
  newerThan,
  rollBack,
  runFile,
  twoWorkspaces,
  withMigrated,
  withWorkspace,
} from './databases.ts';

/** The migration under test. */
const REQUIRED = '20261219205339_workspace_required.sql';

/** The entry of a procurement's addition. */
const ADDED = makeLogEntry<CostAction>('cost.add', { at: '2026-12-04T21:50', summary: 's', comment: 'c' });

/** Who changes the statuses, and why. */
const WHY = { by: makeEmail(), comment: 'agreed', moving: makeMoving() };

/** Why a write is refused in a copy that holds no workspace. */
const REFUSED = 'This copy holds no workspace yet: sign in to make one, then do this again';

/** The copy back before the migration under test. */
async function backBefore(db: Kysely<Database>): Promise<void> {
  for (const file of newerThan(REQUIRED).concat(REQUIRED)) await rollBack(db, file);
}

/** The workspace each row of the settings names, as text. */
async function settingsNaming(db: Kysely<Database>): Promise<(string | null)[]> {
  const { rows } = await sql<{ id: string | null }>`select workspace_id::text as id from settings`.execute(db);
  return rows.map((row) => row.id);
}

/** Why the write is refused, or that it is kept. */
function answerOf(write: Promise<unknown>): Promise<string> {
  return write.then(
    () => 'kept',
    (error: unknown) => (error instanceof RefusedError ? error.message : String(error)),
  );
}

test('two workspaces each keep their own PL-1, CO-001 and settings, and neither changes the other’s', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [scopeFor(acme), scopeFor(lumen)];
    await new DbPayments(db, ours).load(importedDoc(), '2026-12-01T10:00');
    await new DbPayments(db, theirs).load(importedDoc(), '2026-12-02T10:00');
    const step = makeLogEntry('receipt.add', { comment: 'ok' });
    await new DbPayments(db, theirs).keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], step);
    const tool = makeStoredTool({ id: 'CO-001' });
    await new DbCosts(db, ours).keep(tool, ADDED, 0);
    await new DbCosts(db, theirs).keep({ ...tool, title: 'Lumen editor' }, ADDED, 0);
    const eur = await workspaceStores(db, ours).settings.keep('{"currency":"EUR"}', null);
    const usd = await workspaceStores(db, theirs).settings.keep('{"currency":"USD"}', null);
    assert.deepEqual(
      [
        (await new DbPayments(db, ours).get('PL-1'))?.received,
        (await new DbPayments(db, theirs).get('PL-1'))?.received,
        [(await new DbCosts(db, ours).get('CO-001'))?.title, (await new DbCosts(db, theirs).get('CO-001'))?.title],
        [await workspaceStores(db, ours).settings.read(), await workspaceStores(db, theirs).settings.read()],
      ],
      [storedPayment('PL-1').received, [makeReceipt()], [tool.title, 'Lumen editor'], [eur, usd]],
    );
  });
});

test('a write in a copy that holds no workspace is refused with its reason, and nothing is kept', async () => {
  await withMigrated(async (db) => {
    const { settings, access } = workspaceStores(db, COPY_WORKSPACE);
    const none = scopeFor(null);
    const writes: (() => Promise<unknown>)[] = [
      () => settings.keep('{"currency":"EUR"}', null),
      () => access.addClient({ id: randomUUID(), ...makeRegistration() }),
      () => new DbPayments(db, none).load(importedDoc(), '2026-12-01T10:00'),
      () => new DbCosts(db, none).keep(makeStoredTool({ id: 'CO-001' }), ADDED, 0),
      () =>
        new DbProjects(db, none).change({ id: 'app', seen: 0 }, () => ({
          project: makeKnown(),
          step: makeProjectStep(),
        })),
      () => new DbWork(db, none).change((held, id) => workChanged(held, makeStatusAdded(), id), WHY),
    ];
    const refusals: string[] = [];
    for (const write of writes) refusals.push(await answerOf(write()));
    const { rows } = await sql<{ kept: string }>`select concat_ws(',', (select count(*) from settings),
        (select count(*) from agent_key), (select count(*) from agent_clients), (select count(*) from finance),
        (select count(*) from payments), (select count(*) from costs), (select count(*) from cost_log),
        (select count(*) from projects), (select count(*) from task_statuses)) as kept`.execute(db);
    assert.deepEqual([refusals, rows], [writes.map(() => REFUSED), [{ kept: '0,0,0,0,0,0,0,0,0' }]]);
  });
});

test('a copy upgraded with its one workspace keeps every row, and those that named none are given to it', async () => {
  await withWorkspace(async (db, _url, id) => {
    await new DbPayments(db, scopeFor(id)).load(importedDoc(), '2026-12-01T10:00');
    await backBefore(db);
    await sql`insert into settings (id, value) values (1, '{}'::jsonb)`.execute(db);
    for (const file of [REQUIRED, ...newerThan(REQUIRED).reverse()]) await runFile(db, join(MIGRATIONS, file));
    const payments = await new DbPayments(db, scopeFor(id)).all();
    assert.deepEqual(
      [payments.map((p) => p.id).sort(), await settingsNaming(db)],
      [
        importedDoc()
          .payments.map((p) => p.id)
          .sort(),
        [id],
      ],
    );
  });
}, 120_000);

test('a copy that holds no workspace but rows that name none stops the upgrade, naming the tables, and keeps them', async () => {
  await withMigrated(async (db) => {
    await backBefore(db);
    await sql`insert into settings (id, value) values (1, '{}'::jsonb)`.execute(db);
    await sql`insert into agent_key (id, digest) values (1, ${'e'.repeat(64)})`.execute(db);
    await assert.rejects(runFile(db, join(MIGRATIONS, REQUIRED)), {
      message:
        "rows of settings, agent_key name no workspace and the copy holds 0 workspaces; sign in on the version before, so the copy's workspace claims them, then upgrade again",
    });
    const { rows } = await sql<{ digest: string }>`select digest from agent_key`.execute(db);
    assert.deepEqual([await settingsNaming(db), rows], [[null], [{ digest: 'e'.repeat(64) }]]);
  });
}, 120_000);

test('the way back stops while two workspaces hold the same id, and keeps the rows of one', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await workspaceStores(db, scopeFor(acme)).settings.keep('{"currency":"EUR"}', null);
    await workspaceStores(db, scopeFor(lumen)).settings.keep('{"currency":"USD"}', null);
    for (const file of newerThan(REQUIRED)) await rollBack(db, file);
    await assert.rejects(rollBack(db, REQUIRED), {
      message: 'two workspaces hold the same id in settings; the keys on the id alone could not keep both',
    });
    const refused = await settingsNaming(db);
    await sql`delete from settings where workspace_id = ${lumen}::uuid`.execute(db);
    await rollBack(db, REQUIRED);
    const undone = await settingsNaming(db);
    await runFile(db, join(MIGRATIONS, REQUIRED));
    assert.deepEqual([refused.sort(), undone, await settingsNaming(db)], [[acme, lumen].sort(), [acme], [acme]]);
  });
}, 120_000);

test('the agent-key command in a copy that holds no workspace says why, and keeps no key', async () => {
  await withMigrated(async (db, url) => {
    const said: string[] = [];
    const root = folder();
    const env = { CACHE_DIR: join(root, 'data'), STATIC_DIR: root, PORT: '0', DATABASE_URL: url };
    const world = makeWorld({ env, say: (line: string) => said.push(line), stop: new AbortController().signal });
    const code = await main(['agent-key'], world);
    const { rows } = await sql<{ kept: string }>`select count(*)::text as kept from agent_key`.execute(db);
    assert.deepEqual([code, said, rows], [1, [REFUSED], [{ kept: '0' }]]);
  });
});
