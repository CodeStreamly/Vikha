// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project made of the tracker's one on a real PostgreSQL (#729): the project, the key the workspace reads from then on
 * and both lines of history are kept together or not at all, and two people who pick the same one take turns.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { PickedBeside, ProjectPicking } from '../../src/application/projectPorts.ts';
import { TrackerProjectTakenError } from '../../src/domain/pickedProjects.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import type { WorkspaceDraft } from '../../src/domain/workspace.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { FROM_BEFORE } from '../jiraSite.ts';
import { seatOf } from '../memoryMembers.ts';
import { makeKeptPick, makeMade } from '../ownProjects.ts';
import { makeSites } from '../projects.ts';
import { makeKey, makeWorkspaceDraft, makeWorkspaceSettings } from '../workspaces.ts';
import { queriesOf, withMigrated } from './databases.ts';

/** What is kept beside «Harbor»: the key `HRB` read, by Dana, opened to nobody. */
function makeBeside(over: Partial<PickedBeside> = {}): PickedBeside {
  const entry = { by: makeEmail('dana'), comment: 'agreed', summary: 'HRB is read too' };
  return { maker: null, key: 'HRB', entry, ...over };
}

/** «Harbor» of the tracker's, refused as taken once the workspace reads its key. */
const pickHarbor: ProjectPicking = (_known, _starts, chosen) => {
  if (chosen === 'all' || chosen.includes('HRB')) throw new TrackerProjectTakenError('HRB', null);
  return { project: makeKeptPick(), step: makeMade() };
};

/** The body run over a database that holds Acme's workspace, drafted so, and its projects. */
function withAcme(
  draft: Partial<WorkspaceDraft>,
  body: (db: Kysely<Database>, projects: DbProjects, id: string) => Promise<void>,
): Promise<void> {
  return withMigrated(async (db) => {
    const kept = await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft(draft));
    const id = kept?.id ?? '';
    await body(db, new DbProjects(db, scopeFor(id)), id);
  });
}

/** The first workspace's settings as kept, and the lines of their history. */
async function settingsKept(db: Kysely<Database>): Promise<{ settings: unknown; lines: unknown[] }> {
  const { rows } = await sql<{ settings: unknown }>`SELECT settings FROM workspaces`.execute(db);
  const lines = await db.selectFrom('workspace_log').select(['by_person', 'comment', 'summary']).execute();
  const told = lines.map(({ by_person: by, comment, summary }) => ({ by, comment, summary }));
  return { settings: rows[0]?.settings, lines: told };
}

test('AC3: a picked project is kept with its source and key, the workspace reading it too, each with its line', async () => {
  await withAcme({}, async (db, projects) => {
    const before = await settingsKept(db);
    const whole = { ...makeKeptPick(), log: [makeMade()] };
    assert.deepEqual([await projects.pick(pickHarbor, makeBeside()), await projects.all()], [whole, [whole]]);
    const { tracker } = makeWorkspaceSettings();
    const read = { ...tracker, projects: ['ACME', 'HRB'], project: 'ACME' };
    const after = await settingsKept(db);
    assert.deepEqual(after.settings, { timeOff: { calendarId: '' }, tracker: read });
    assert.deepEqual(after.lines, [...before.lines, makeBeside().entry]);
  });
});

test('AC3: settings kept before several projects gain the key beside the one they read, and lose nothing', async () => {
  await withAcme({}, async (db, projects) => {
    await sql`UPDATE workspaces SET settings =
      '{"later": 1, "timeOff": {"calendarId": ""}, "tracker": {"site": "https://acme.example", "project": "ACME",
        "email": "", "prioritiesPage": "", "later": 2}}'::jsonb`.execute(db);
    await projects.pick(pickHarbor, makeBeside());
    const tracker = { site: 'https://acme.example', project: 'ACME', projects: ['ACME', 'HRB'] };
    assert.deepEqual((await settingsKept(db)).settings, {
      ...{ later: 1, timeOff: { calendarId: '' } },
      tracker: { ...tracker, way: FROM_BEFORE.way, email: '', prioritiesPage: '', later: 2 },
    });
  });
});

test('a workspace that reads every project of the tracker goes on reading every one', async () => {
  const { tracker, ...settings } = makeWorkspaceSettings();
  const every = { ...tracker, projects: 'all' as const };
  await withAcme({ settings: { ...settings, tracker: every } }, async (db, projects) => {
    await projects.pick(() => ({ project: makeKeptPick(), step: makeMade() }), makeBeside());
    const tracked = { ...every, project: '' };
    assert.deepEqual((await settingsKept(db)).settings, { ...settings, timeOff: { calendarId: '' }, tracker: tracked });
  });
});

test('AC5: of two who pick the same project at once one makes it and the other is told that it is taken', async () => {
  await withAcme({}, async (db, projects) => {
    const picked = (): Promise<unknown> => projects.pick(pickHarbor, makeBeside()).catch((error: unknown) => error);
    const both = await Promise.all([picked(), picked()]);
    const refused = both.filter((told) => told instanceof Error);
    assert.deepEqual([both.length, refused], [2, [new TrackerProjectTakenError('HRB', null)]]);
    assert.equal((await projects.all()).length, 1);
    assert.equal((await settingsKept(db)).lines.length, 1);
  });
});

test('AC3: a line of the settings’ history that is refused leaves no project, no key and nothing opened', async () => {
  await withAcme({}, async (db, projects, id) => {
    const access = { projects: ['acmewebsite'] };
    const member = workspaceMember({ email: makeEmail('dana'), person: null, role: 'manager', access });
    await new DbMembers(db, assert.fail).change(id, seatOf({ member, by: makeEmail('nadia'), note: 'let in' }));
    const before = await settingsKept(db);
    const entry = { ...makeBeside().entry, comment: 'x'.repeat(100_000) };
    await assert.rejects(projects.pick(pickHarbor, makeBeside({ maker: makeEmail('dana'), entry })), /check/u);
    assert.deepEqual([await projects.all(), await settingsKept(db)], [[], before]);
    const members = await db.selectFrom('workspace_members').select('access').execute();
    assert.deepEqual(members, [{ access: member.access }]);
  });
});

test('AC3: a project picked is opened to its maker', async () => {
  await withAcme({}, async (db, projects, id) => {
    const access = { projects: ['acmewebsite'] };
    const member = workspaceMember({ email: makeEmail('dana'), person: null, role: 'manager', access });
    await new DbMembers(db, assert.fail).change(id, seatOf({ member, by: makeEmail('nadia'), note: 'let in' }));
    await projects.pick(pickHarbor, makeBeside({ maker: makeEmail('dana') }));
    const members = await db.selectFrom('workspace_members').select('access').execute();
    assert.deepEqual(members, [{ access: { ...member.access, projects: ['acmewebsite', 'harbor'] } }]);
  });
});

test('a project is picked in the same number of queries beside one and beside twenty', async () => {
  await withAcme({}, async (db, projects, id) => {
    const run = async (count: number): Promise<number> => {
      await projects.keep(() => makeSites(count));
      const code = `N${String(count)}`;
      const project = makeKeptPick({ id: `new${String(count)}`, name: `New ${String(count)}`, code });
      const beside = makeBeside({ key: code });
      return queriesOf(db, (counted) =>
        new DbProjects(counted, scopeFor(id)).pick(() => ({ project, step: makeMade() }), beside),
      );
    };
    assert.equal(await run(1), await run(20));
  });
});

test('a copy that holds no workspace picks no project, and says why', async () => {
  await withMigrated(async (db) => {
    await assert.rejects(new DbProjects(db, scopeFor(null)).pick(pickHarbor, makeBeside()), RefusedError);
  });
});
