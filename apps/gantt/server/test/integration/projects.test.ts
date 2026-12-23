// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects a workspace knows on a real PostgreSQL: kept as learned, a renamed one in its own row, each workspace
 * reading only its own, and a delete of the workspace taking them.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { ConflictError } from '../../src/domain/conflict.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { makeKnown, makeLumen, makeProjectStep } from '../projects.ts';
import { makeKey } from '../workspaces.ts';
import { COPY_WORKSPACE, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** The website after its rename, its first name kept with its day and a client's own name with none. */
function makeRenamed(): ReturnType<typeof makeKnown> {
  const formerNames = [
    { name: 'Acme — Website', until: '2026-12-10' },
    { name: 'Acme Portal', until: null },
  ];
  return makeKnown({ name: 'Acme Shop', sources: [{ id: 't-1', name: 'Acme Shop' }], formerNames });
}

test('AC1: a project is read back as learned, and its rename is kept in the same row', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    const app = makeKnown({ id: 'app', name: 'App', sources: [] });
    await store.keep(() => [makeKnown(), app]);
    const first = await store.all();
    const answered = await store.keep((known) => known.map((one) => (one.id === 'app' ? one : makeRenamed())));
    const { rows } = await sql<{ project: string; changed: boolean }>`SELECT project, updated_at IS NOT NULL AS changed
      FROM projects ORDER BY project`.execute(db);
    assert.deepEqual(
      [first, answered, await store.all(), rows],
      [
        [makeKnown(), app],
        [makeRenamed(), app],
        [makeRenamed(), app],
        [
          { project: 'acmewebsite', changed: true },
          { project: 'app', changed: false },
        ],
      ],
    );
  });
});

test('two that learn at once take turns, so the second learns from what the first kept', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    const add = (id: string): Promise<unknown> => store.keep((known) => [...known, makeKnown({ id })]);
    const count = (): Promise<unknown> =>
      store.keep((known) => [...known, makeKnown({ id: `after${String(known.length)}` })]);
    await Promise.all([add('one'), count()]);
    assert.equal((await store.all()).length, 2);
    await count();
    assert.equal((await store.all()).at(-1)?.id, 'after2');
  });
});

test('nothing learned writes nothing', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    assert.deepEqual([await store.keep((known) => known), await store.all()], [[], []]);
  });
});

test('two workspaces keep a project under one id apart, and the delete of one takes its own alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbProjects(db, scopeFor(acme)), new DbProjects(db, scopeFor(lumen))];
    await ours.keep(() => [makeKnown()]);
    const before = await theirs.all();
    await theirs.keep(() => [makeRenamed()]);
    const kept = await ours.all();
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    assert.deepEqual([before, kept, await ours.all(), await theirs.all()], [[], [makeKnown()], [], [makeRenamed()]]);
  });
});

test('AC2: a change is kept with its line, at the end of the history, and read back with what was before', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    const [first, second] = [makeProjectStep(), makeProjectStep({ action: 'project.restore', comment: 'a mistake' })];
    const opened = { id: 'acmewebsite', seen: 0 };
    const coded = makeKnown({ code: 'AW' });
    const made = await store.change(opened, () => ({ project: coded, step: first }));
    const back = await store.change({ ...opened, seen: 1 }, () => ({ project: makeKnown(), step: second }));
    assert.deepEqual(
      [made, back, await store.all()],
      [
        { ...coded, log: [first] },
        { ...makeKnown(), log: [first, second] },
        [{ ...makeKnown(), log: [first, second] }],
      ],
    );
  });
});

test('AC2: of two projects each has its own history, and a change goes at the end of its own', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    await store.keep(() => [makeKnown(), makeLumen()]);
    const [first, second] = [makeProjectStep(), makeProjectStep({ comment: 'and again' })];
    await store.change({ id: 'lumenworks', seen: 0 }, () => ({ project: makeLumen(), step: first }));
    await store.change({ id: 'lumenworks', seen: 1 }, () => ({ project: makeLumen(), step: second }));
    assert.deepEqual(await store.all(), [makeKnown(), { ...makeLumen(), log: [first, second] }]);
  });
});

test('AC2: a change opened before another was saved is refused, and neither the project nor its history grows', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    const save = (code: string): Promise<unknown> =>
      store.change({ id: 'acmewebsite', seen: 0 }, () => ({ project: makeKnown({ code }), step: makeProjectStep() }));
    const answers = await Promise.all(
      [save('ONE'), save('TWO')].map((saved) => saved.catch((error: unknown) => error)),
    );
    const refused = answers.filter((answer) => answer instanceof ConflictError);
    assert.deepEqual([refused.length, (await store.all()).map(({ log }) => log?.length)], [1, [1]]);
    assert.match(String(refused[0]), /This project changed since you opened it/u);
  });
});

test('a change learned from the tracker leaves the code and the history as they are', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    const step = makeProjectStep();
    await store.change({ id: 'lumenworks', seen: 0 }, () => ({ project: makeLumen(), step }));
    await store.keep((known) => known.map((project) => ({ ...project, name: 'Lumen Studio' })));
    assert.deepEqual(await store.all(), [{ ...makeLumen({ name: 'Lumen Studio' }), log: [step] }]);
  });
});

test('AC3: the database itself refuses one code for two projects of a workspace, and takes projects with none', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    await store.keep(() => [makeKnown(), makeKnown({ id: 'app', name: 'App' })]);
    const twins = store.keep((known) => known.map((project) => ({ ...project, code: 'TWIN' })));
    await assert.rejects(twins, { constraint: 'projects_workspace_id_code_key' });
  });
});

test('a copy that holds no workspace keeps no change, and says why', async () => {
  await withMigrated(async (db) => {
    const store = new DbProjects(db, scopeFor(null));
    const change = store.change({ id: 'app', seen: 0 }, () => ({ project: makeKnown(), step: makeProjectStep() }));
    await assert.rejects(change, RefusedError);
  });
});
