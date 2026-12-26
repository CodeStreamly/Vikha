// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects made in Vikha itself on a real PostgreSQL: kept with their days and the line that made them, opened to
 * their maker alone, and the migration that brings them, there and back.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { join } from 'node:path';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeEmail } from '../factories.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeKnown, makeLumen, makeProjectStep, makeSites } from '../projects.ts';
import {
  COPY_WORKSPACE,
  newerThan,
  queriesOf,
  rollBack,
  runFile,
  twoWorkspaces,
  withMigrated,
  withWorkspace,
} from './databases.ts';

/** «Harbor» as made, with the first line of its history. */
function makeAdded(): ReturnType<Parameters<DbProjects['add']>[0]> {
  return { project: makeHarbor(), step: makeMade() };
}

test('AC1: a project made in Vikha is read back with its days and the line that made it, which has nothing before it', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    await store.keep(() => [makeKnown()]);
    const added = await store.add(makeAdded, null);
    const whole = { ...makeHarbor(), log: [makeMade()] };
    assert.deepEqual([added, await store.all()], [whole, [makeKnown(), whole]]);
  });
});

test('AC4: its days are changed and its deadline taken away, each kept with what was before', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    await store.add(makeAdded, null);
    const own = { start: '2026-12-14', deadline: null };
    const naming = { name: 'Harbor', code: null, formerNames: [] };
    const step = makeProjectStep({ before: { ...naming, start: '2026-12-07', deadline: '2027-02-26' } });
    await store.change({ id: 'harbor', seen: 1 }, () => ({ project: makeHarbor({ own }), step }));
    assert.deepEqual(await store.all(), [{ ...makeHarbor({ own }), log: [makeMade(), step] }]);
  });
});

/** Keep a member of the workspace, seeing these projects. */
async function keepMember(db: Kysely<Database>, id: string, name: string, projects?: string[]): Promise<void> {
  const access = projects === undefined ? {} : { projects };
  const member = workspaceMember({ email: makeEmail(name), person: null, role: 'manager', access });
  await new DbMembers(db).keep(id, { member, by: makeEmail('nadia'), note: 'let in' });
}

/** The members of every workspace by email: the projects they see, and who changed them last and why. */
async function reached(db: Kysely<Database>): Promise<unknown[]> {
  const { rows } = await sql<{ line: unknown }>`SELECT jsonb_build_array(email, access -> 'projects', changed_by,
    change_note) AS line FROM workspace_members ORDER BY workspace_id = ${COPY_WORKSPACE} DESC, email`.execute(db);
  return rows.map(({ line }) => line);
}

test('AC1: the project is added to those its maker sees, and nobody else’s access changes, here or in another workspace', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await keepMember(db, acme, 'dana', ['acmewebsite']);
    await keepMember(db, acme, 'omar', ['acmewebsite']);
    await keepMember(db, lumen, 'dana', ['acmewebsite']);
    await new DbProjects(db, scopeFor(acme)).add(makeAdded, makeEmail('dana'));
    const [dana, omar, nadia] = [makeEmail('dana'), makeEmail('omar'), makeEmail('nadia')];
    assert.deepEqual(await reached(db), [
      [dana, ['acmewebsite', 'harbor'], dana, 'Made the project «Harbor»'],
      [omar, ['acmewebsite'], nadia, 'let in'],
      [dana, ['acmewebsite'], nadia, 'let in'],
    ]);
  });
});

test('a maker whose access was widened to every project, or taken away, meanwhile is left as they are', async () => {
  await withWorkspace(async (db, _url, id) => {
    await keepMember(db, id, 'dana');
    await keepMember(db, id, 'omar', ['acmewebsite']);
    await sql`UPDATE workspace_members SET state = 'left' WHERE email = ${makeEmail('omar')}`.execute(db);
    const before = await reached(db);
    const store = new DbProjects(db, COPY_WORKSPACE);
    await store.add(makeAdded, makeEmail('dana'));
    const pier = makeHarbor({ id: 'pier', name: 'Pier' });
    await store.add(() => ({ project: pier, step: makeMade() }), makeEmail('omar'));
    assert.deepEqual(await reached(db), before);
  });
});

test('a project refused is not made, and opens nothing to its maker', async () => {
  await withWorkspace(async (db, _url, id) => {
    await keepMember(db, id, 'dana', ['acmewebsite']);
    const before = await reached(db);
    const store = new DbProjects(db, COPY_WORKSPACE);
    const refused = store.add(() => {
      throw new RefusedError('taken');
    }, makeEmail('dana'));
    await assert.rejects(refused, RefusedError);
    assert.deepEqual([await store.all(), await reached(db)], [[], before]);
  });
});

test('a copy that holds no workspace makes no project, and says why', async () => {
  await withMigrated(async (db) => {
    await assert.rejects(new DbProjects(db, scopeFor(null)).add(makeAdded, null), RefusedError);
  });
});

test('two people who make projects at once take turns, so the second is made beside the first', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    const add = (): Promise<unknown> =>
      store.add((kept) => {
        const id = `harbor${String(kept.length)}`;
        return { project: makeHarbor({ id, name: id }), step: makeMade() };
      }, null);
    await Promise.all([add(), add()]);
    assert.deepEqual(
      (await store.all()).map(({ id }) => id),
      ['harbor0', 'harbor1'],
    );
  });
});

test('a project is made in the same number of queries beside one and beside twenty', async () => {
  await withWorkspace(async (db) => {
    const run = async (count: number): Promise<number> => {
      await new DbProjects(db, COPY_WORKSPACE).keep(() => makeSites(count));
      const project = makeHarbor({ id: `new${String(count)}`, name: `New ${String(count)}` });
      return queriesOf(db, (counted) =>
        new DbProjects(counted, COPY_WORKSPACE).add(() => ({ project, step: makeMade() }), makeEmail()),
      );
    };
    assert.equal(await run(1), await run(20));
  });
});

test('the database itself takes no own project without a start, due before it, or with a source, and no days of any other', async () => {
  await withWorkspace(async (db) => {
    const refused = async (values: string): Promise<unknown> =>
      sql`INSERT INTO projects (workspace_id, project, name, is_own, first_day, deadline, sources)
        SELECT id, 'harbor', 'Harbor', ${sql.raw(values)} FROM workspaces`
        .execute(db)
        .then(() => null)
        .catch((error: unknown) => (error instanceof Error && 'constraint' in error ? error.constraint : error));
    assert.deepEqual(
      [
        await refused(`true, null, null, '[]'`),
        await refused(`true, '2026-12-07', '2026-12-06', '[]'`),
        await refused(`false, '2026-12-07', null, '[]'`),
        await refused(`false, null, '2026-12-07', '[]'`),
        await refused(`true, '2026-12-07', null, '[{"id": "t-1", "name": "Harbor"}]'`),
        await refused(`true, '2026-12-07', '2026-12-07', '[]'`),
      ],
      [
        'projects_own_has_days',
        'projects_own_has_days',
        'projects_own_has_days',
        'projects_own_has_days',
        'projects_own_has_no_source',
        null,
      ],
    );
  });
});

/** The migration that keeps the projects made in Vikha itself. */
const OWN = '20261226164951_vikha_own_projects.sql';

/** The projects and their histories as the version before reads them. */
async function rowsBefore(db: Kysely<Database>): Promise<unknown[]> {
  const { rows } = await sql<{ line: unknown }>`SELECT jsonb_build_array(p.project, p.name, p.code, p.sources,
    p.former_names, p.created_at, p.updated_at, l.position, l.action, l.comment, l.summary, l.naming_before) AS line
    FROM projects p LEFT JOIN project_log l USING (workspace_id, project) ORDER BY p.project, l.position`.execute(db);
  return rows.map(({ line }) => line);
}

test('the projects and the history of today stay as they are through the migration, its rollback and the migration again', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    await store.keep(() => [makeKnown(), makeLumen()]);
    await store.change({ id: 'lumenworks', seen: 0 }, () => ({ project: makeLumen(), step: makeProjectStep() }));
    const before = await rowsBefore(db);
    for (const file of [...newerThan(OWN), OWN]) await rollBack(db, file);
    const back = await rowsBefore(db);
    await runFile(db, join(MIGRATIONS, OWN));
    assert.deepEqual([before.length, back, await rowsBefore(db)], [2, before, before]);
    assert.deepEqual(await store.all(), [makeKnown(), { ...makeLumen(), log: [makeProjectStep()] }]);
  });
}, 120_000);

test('the rollback stops while a project made in Vikha is kept, and that project stays whole', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProjects(db, COPY_WORKSPACE);
    await store.add(makeAdded, null);
    for (const file of newerThan(OWN)) await rollBack(db, file);
    const message = 'projects holds one made in Vikha itself; keep this migration while any exists';
    await assert.rejects(rollBack(db, OWN), { message });
    assert.deepEqual(await store.all(), [{ ...makeHarbor(), log: [makeMade()] }]);
  });
}, 120_000);
