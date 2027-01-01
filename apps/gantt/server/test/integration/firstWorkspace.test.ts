// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which workspace is the copy's first, on a real PostgreSQL: the copy's mark names it, an upgraded copy's mark gets it
 * from what the copy kept, and a copy whose first was deleted starts with none and serves the others.
 *
 * @remarks
 * The releases are never asked: their sender refuses, as with no network.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test, vi } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { posted, toCopy } from '../authorizing.ts';
import { makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { AcmeBrowser, wiredCopy } from './acmeCopy.ts';
import { newerThan, rollBack, runFile, withDatabase, withMigrated } from './databases.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));

/** The migration that names the first workspace in the copy's mark. */
const FIRST = '20261222141541_copy_first_workspace.sql';

/** The day the copy first held a workspace, as its mark keeps it, to the microsecond. */
const MARKED = '2026-12-01 09:00:00.123456+00';

/** The day the copy began to keep the names it is entered by, and with them demos beside its first. */
const NAMES_KEPT = '2026-12-20 10:00:00+00';

/** A workspace of a copy before the upgrade: its name, where it came from (null: not said) and when it was made. */
type Held = readonly [name: string, origin: string | null, made: string];

/** The copy back before its mark named the first workspace, marked, holding these. */
async function beforeWith(db: Kysely<Database>, held: readonly Held[]): Promise<void> {
  for (const file of newerThan(FIRST.replace('.sql', ''))) await rollBack(db, file);
  await sql`insert into copy_marks (first_workspace_at) values (${MARKED}::timestamptz)`.execute(db);
  await sql`update schema_migrations set applied_at = ${NAMES_KEPT}::timestamptz
    where version = '20261220210337_entered_names'`.execute(db);
  await sql`insert into workspaces (name, address, settings, created_at)
    select name, 'w-' || place, jsonb_strip_nulls(jsonb_build_object('origin', origin)), made::timestamptz
    from jsonb_array_elements(${JSON.stringify(held)}::jsonb) with ordinality as one (row, place),
      lateral (select row ->> 0 as name, row ->> 1 as origin, row ->> 2 as made) as named`.execute(db);
}

/** The name of the workspace each mark says is the first; null for a mark that names none. */
async function marked(db: Kysely<Database>): Promise<(string | null)[]> {
  const marks = db.selectFrom('copy_marks').leftJoin('workspaces', 'workspaces.id', 'copy_marks.first_workspace_id');
  return (await marks.select('workspaces.name').execute()).map(({ name }) => name);
}

/** Copies before the upgrade, each with the workspace its mark names after it. */
const COPIES: readonly (readonly [which: string, held: readonly Held[], first: string | null])[] = [
  [
    'its first, drafted from the environment, and a demo beside it',
    [
      ['Acme', null, MARKED],
      ['Lumen Works', 'demo', '2026-12-21 10:00:00+00'],
    ],
    'Acme',
  ],
  [
    'its first, a demo, and one made beside it',
    [
      ['Demo', 'demo', MARKED],
      ['Studio', 'made', '2026-12-19 10:00:00+00'],
    ],
    'Demo',
  ],
  [
    'a demo made again after a delete, before any demo was made beside a first',
    [
      ['Demo', 'demo', '2026-12-10 10:00:00+00'],
      ['Lumen Works', 'demo', '2026-12-21 10:00:00+00'],
    ],
    'Demo',
  ],
  [
    'only the ones made beside its deleted first',
    [
      ['Studio', 'made', '2026-12-19 10:00:00+00'],
      ['Lumen Works', 'demo', '2026-12-21 10:00:00+00'],
    ],
    null,
  ],
  ['no workspace any more', [], null],
];

test.each(COPIES)(
  'an upgraded copy that holds %s',
  async (_which, held, first) => {
    await withMigrated(async (db) => {
      await beforeWith(db, held);
      await runFile(db, join(MIGRATIONS, FIRST));
      assert.deepEqual(await marked(db), [first]);
    });
  },
  120_000,
);

test('the way back keeps every workspace, and the upgrade again names the same first', async () => {
  await withMigrated(async (db) => {
    await beforeWith(db, [['Acme', null, MARKED]]);
    await runFile(db, join(MIGRATIONS, FIRST));
    await rollBack(db, FIRST);
    await runFile(db, join(MIGRATIONS, FIRST));
    assert.deepEqual(await marked(db), ['Acme']);
  });
}, 120_000);

test('the way back stops where the version before would take another workspace for the first, and changes nothing', async () => {
  await withMigrated(async (db) => {
    await beforeWith(db, [['Lumen Works', 'demo', '2026-12-21 10:00:00+00']]);
    await runFile(db, join(MIGRATIONS, FIRST));
    await assert.rejects(rollBack(db, FIRST), {
      message: "copy_marks names this copy's first workspace, or none; the version before would read another one",
    });
    assert.deepEqual(await marked(db), [null]);
  });
}, 120_000);

test('the first the copy ever held is known from one kept first after it was deleted, and from one beside it', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const [first, beside] = [
      (await store.keepFirst(makeWorkspaceDraft()))?.id ?? '',
      (await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), null)).id,
    ];
    const before = [await store.isFirstEver(first), await store.isFirstEver(beside)];
    await store.wipe(first);
    await store.wipe(beside);
    const next = (await store.keepFirst(makeWorkspaceDraft({ name: 'Lumen Works' })))?.id ?? '';
    assert.deepEqual(
      [before, (await store.first())?.name, await store.isFirstEver(next)],
      [[true, false], 'Lumen Works', false],
    );
  });
}, 120_000);

test('an upgraded copy knows the workspace of its mark’s moment for the first it ever held, and no later one', async () => {
  await withMigrated(async (db) => {
    await beforeWith(db, [
      ['Acme', null, MARKED],
      ['Lumen Works', 'demo', '2026-12-19 10:00:00+00'],
    ]);
    await runFile(db, join(MIGRATIONS, FIRST));
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const kept = await db.selectFrom('workspaces').select(['id', 'name']).orderBy('name').execute();
    const known = await Promise.all(kept.map(async ({ id, name }) => [name, await store.isFirstEver(id)]));
    assert.deepEqual(known, [
      ['Acme', true],
      ['Lumen Works', false],
    ]);
  });
}, 120_000);

/** The copy entered as Ola, its first's owner, and as Dana, who makes a demo beside it; then the first deleted. */
async function withFirstDeleted(url: string): Promise<void> {
  const { services, app, db } = await wiredCopy(url);
  await new AcmeBrowser(app).send('POST /api/who', posted('/api/who', { name: 'Ola' }));
  const dana = new AcmeBrowser(app);
  await dana.send('POST /api/who', posted('/api/who', { name: 'Dana' }));
  await dana.send('POST /api/workspaces', posted('/api/workspaces', { name: 'Demo', start: 'example' }));
  await services.workspace.remove({ by: 'copy key', name: services.workspace.held()?.name ?? '' });
  await db.destroy();
}

test('a copy whose first was deleted starts with none; a demo’s owner reaches their plan and the updates', async () => {
  await withDatabase(async (url) => {
    await withFirstDeleted(url);
    const { services, app, db } = await wiredCopy(url);
    const browser = new AcmeBrowser(app);
    await browser.send('POST /api/who', posted('/api/who', { name: 'Dana' }));
    await browser.send('GET /api/plan', toCopy('/api/plan'));
    await browser.send('GET /api/updates', toCopy('/api/updates'));
    await browser.send('POST /api/updates/check', posted('/api/updates/check', {}));
    await browser.send('POST /api/updates', posted('/api/updates', { version: '9.9.9' }));
    const held = await db.selectFrom('workspaces').select('name').execute();
    await db.destroy();
    assert.deepEqual(
      [services.workspace.held(), held, browser.answers.map((answer) => answer.status)],
      [null, [{ name: 'Demo' }], [200, 200, 200, 502, 422]],
    );
    assert.equal(
      browser.answers.at(-1)?.body.trim(),
      '{"error":"this copy is updated by command, in its folder: bash upgrade.sh 9.9.9"}',
    );
  });
}, 120_000);
