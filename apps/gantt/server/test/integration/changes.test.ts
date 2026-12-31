// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The changes told and heard on a real PostgreSQL: every write in a workspace tells it, a write undone tells nothing,
 * a sync with the tracker tells it, a lost connection is opened again, and a server told to stop ends its streams.
 *
 * @remarks
 * What a write told is counted until another workspace, told after it, is heard: PostgreSQL keeps their order.
 */
import assert from 'node:assert/strict';
import { Socket } from 'node:net';
import { workspaceMember, type CostAction } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test, vi } from 'vitest';
import { startingFinance } from '../../src/domain/importing.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { changing, DbChanges, listenerAt, tellChanged } from '../../src/infrastructure/database/changes.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSettings } from '../../src/infrastructure/database/stores.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { wire } from '../../src/wiring.ts';
import { seatOf } from '../memoryMembers.ts';
import { EventReader } from '../changing.ts';
import { makeNewcomer } from '../copying.ts';
import { makeEmail, makeLogEntry, makeReceipt, makeStoredFee } from '../factories.ts';
import { folder, KeptReports, servedUntilStopped } from '../serving.ts';
import { cookieHeader, cookiesSet } from '../signingIn.ts';
import { FIXTURES, importedDoc } from '../support.ts';
import { makeWorkspaceChanging, makeKey, makeTeamToml, makeWorkspaceDraft } from '../workspaces.ts';
import { twoWorkspaces, withDatabase, withMigrated } from './databases.ts';
import { heldBy, workspaceTables } from './quillbrook.ts';
import { connectTrackers } from './trackedWorkspaces.ts';
import {
  clientsConnected,
  decisionsMade,
  keyChanged,
  letIn,
  namesAndInvitations,
  peopleKept,
  untold,
  type Write,
} from './workspaceWrites.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));

/**
 * The workspace tables no open page follows, by name: a write in them tells nothing.
 *
 * @remarks
 * The mark a page follows (`src/domain/seenMark.ts`) is read from none: a note on a person is its author's alone (#12),
 * a tracker's tasks are told once the plan is drawn from them (#235), a visit with the list of workspaces (#388).
 */
const SILENT = ['person_notes', 'tracker_pulls', 'tracker_tasks', 'workspace_visits'];

/** Every write the stores make of what a page shows of the workspace, in an order in which each one can be made. */
function writesIn(db: Kysely<Database>, id: string): Write[] {
  const scope = scopeFor(id);
  const [payments, costs] = [new DbPayments(db, scope), new DbCosts(db, scope)];
  const [settings, workspaces] = [new DbSettings(db, scope), new DbWorkspaces(db, new Sealer(makeKey()))];
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'member' });
  const step = (action: CostAction): ReturnType<typeof makeLogEntry<CostAction>> =>
    makeLogEntry(action, { comment: 'bank' });
  const received = makeLogEntry('receipt.add', { comment: 'bank' });
  const entry = { by: makeEmail(), comment: '', summary: 'Renamed' };
  const renamed = makeWorkspaceDraft({ name: 'Acme Works' });
  return [
    ['owner', () => workspaces.keepOwner(id, makeEmail())],
    ['team', () => workspaces.keepTeam(id, makeTeamToml())],
    ['workspace', () => workspaces.change(id, makeWorkspaceChanging(renamed, entry))],
    ['workspace with no line', () => workspaces.change(id, makeWorkspaceChanging({ name: 'Acme' }))],
    ['workspace moved', () => workspaces.change(id, makeWorkspaceChanging({ address: 'acme-works' }, entry))],
    ['member', () => new DbMembers(db, assert.fail).change(id, seatOf({ member, by: makeEmail('nadia'), note: '' }))],
    ['settings', () => settings.keep('{"motto": "Ship it"}', null)],
    ['rates taken', () => payments.keepRates(startingFinance(null))],
    ['import', () => payments.load(importedDoc(), '2026-12-01T10:00')],
    ['receipts', () => payments.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], received)],
    ['cost', () => costs.keep(makeStoredFee(), step('cost.add'), 0)],
    ['cost deleted', () => costs.remove({ id: 'CO-001', seen: 1 }, step('cost.delete'))],
    ['cost restored', () => costs.restore({ id: 'CO-001', seen: 2 }, step('cost.restore'))],
    ...clientsConnected(db, id),
    ...keyChanged(db, id),
    ...namesAndInvitations(db, id),
    ...decisionsMade(db, id),
    ...peopleKept(db, id),
    ['wiped', () => workspaces.wipe(id)],
  ];
}

/** Run the body with the changes heard on a connection of their own, closed afterwards. */
async function whileHearing<T>(url: string, body: (changes: DbChanges) => Promise<T>): Promise<T> {
  const changes = new DbChanges(() => listenerAt(url, null));
  await changes.open();
  try {
    return await body(changes);
  } finally {
    await changes.close();
  }
}

/** Resolves once the workspace is told. */
function toldOnce(changes: DbChanges, id: string): Promise<null> {
  return new Promise((resolve) => {
    const leave = changes.hear(id, () => {
      leave();
      resolve(null);
    });
  });
}

/** How many times the first workspace was told by the write; the second is told after it to mark the end. */
async function timesTold(
  { db, changes }: { readonly db: Kysely<Database>; readonly changes: DbChanges },
  [id, other]: readonly [string, string],
  write: () => Promise<unknown>,
): Promise<number> {
  let told = 0;
  const leave = changes.hear(id, () => (told += 1));
  await write();
  const isOver = toldOnce(changes, other);
  await tellChanged({ db, scope: scopeFor(other) });
  await isOver;
  leave();
  return told;
}

/** The tables whose rows of the workspace are not the same in the two. */
function changedTables(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return Object.keys(after).filter((table) => JSON.stringify(before[table]) !== JSON.stringify(after[table]));
}

/** How many times each of these writes told the first workspace, by what it does, and the tables they changed there. */
async function made(
  at: { readonly db: Kysely<Database>; readonly changes: DbChanges },
  ids: readonly [string, string],
  writes: readonly Write[],
): Promise<readonly [told: [string, number][], touched: Set<string>]> {
  const [told, touched]: [[string, number][], Set<string>] = [[], new Set()];
  for (const [name, write] of writes) {
    const before = await heldBy(at.db, ids[0]);
    told.push([name, await timesTold(at, ids, write)]);
    for (const table of changedTables(before, await heldBy(at.db, ids[0]))) touched.add(table);
  }
  return [told, touched];
}

test('AC1: every write in a workspace tells it once, and no table a page is read from is without such a write', async () => {
  await withMigrated(async (db, url) => {
    await whileHearing(url, async (changes) => {
      const ids = await twoWorkspaces(db);
      const writes = writesIn(db, ids[0]);
      const [told, touched] = await made({ db, changes }, ids, writes);
      assert.deepEqual(
        told,
        writes.map(([name]) => [name, 1]),
      );
      const tables = [...(await workspaceTables(db)), 'workspaces'];
      assert.deepEqual([...touched, ...SILENT].sort(), tables.sort());
    });
  });
}, 120_000);

test('a write in a table no open page follows tells nothing, and each such table has one', async () => {
  await withMigrated(async (db, url) => {
    await whileHearing(url, async (changes) => {
      const ids = await twoWorkspaces(db);
      await connectTrackers(db);
      const [told, touched] = await made({ db, changes }, ids, untold(db, ids[0]));
      const none = [
        ['note on a person', 0],
        ['tasks pulled', 0],
        ['visit', 0],
      ];
      assert.deepEqual([told, [...touched].sort()], [none, SILENT]);
    });
  });
});

test('AC3: a write in one workspace tells no other', async () => {
  await withMigrated(async (db, url) => {
    await whileHearing(url, async (changes) => {
      const [acme, lumen] = await twoWorkspaces(db);
      const write = (): Promise<unknown> => new DbSettings(db, scopeFor(lumen)).keep('{"motto": "Ours"}', null);
      assert.equal(await timesTold({ db, changes }, [acme, lumen], write), 0);
    });
  });
});

test('AC3: a call a client makes tells nothing', async () => {
  await withMigrated(async (db, url) => {
    await whileHearing(url, async (changes) => {
      const ids = await twoWorkspaces(db);
      const agents = new DbAgentConnections(db);
      let grant = '';
      await timesTold({ db, changes }, ids, async () => (grant = await letIn(db, ids[0])));
      assert.equal(
        await timesTold({ db, changes }, ids, () => agents.used({ id: grant, workspace: ids[0] }, 1_800_000_600)),
        0,
      );
    });
  });
});

test('a write that is undone tells nothing', async () => {
  await withMigrated(async (db, url) => {
    await whileHearing(url, async (changes) => {
      const ids = await twoWorkspaces(db);
      const undone = (): Promise<void> =>
        assert.rejects(
          db.transaction().execute(async (trx) => {
            await tellChanged({ db: trx, scope: scopeFor(ids[0]) });
            throw new Error('undone');
          }),
          /undone/u,
        );
      const refused = (): Promise<void> =>
        assert.rejects(
          changing({ db, scope: scopeFor(ids[0]) }, () => Promise.reject(new Error('refused'))),
          /refused/u,
        );
      const told = [await timesTold({ db, changes }, ids, undone), await timesTold({ db, changes }, ids, refused)];
      assert.deepEqual(told, [0, 0]);
    });
  });
});

test('AC5: a connection the database ends is opened again: everyone is called, and hears what is told next', async () => {
  await withMigrated(async (db, url) => {
    const [acme] = await twoWorkspaces(db);
    const lost: string[] = [];
    const changes = new DbChanges(
      () => listenerAt(url, null),
      (error) => lost.push(error.message),
    );
    await changes.open();
    const again = toldOnce(changes, acme);
    await sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = current_database() AND query LIKE 'LISTEN %'`.execute(db);
    await again;
    const next = toldOnce(changes, acme);
    await tellChanged({ db, scope: scopeFor(acme) });
    await next;
    await changes.close();
    assert.match(lost[0] ?? '', /terminat/u);
  });
});

test('the connection that listens is kept alive, so one cut off without a word is found lost', async () => {
  await withMigrated(async (_db, url) => {
    const keptAlive = vi.spyOn(Socket.prototype, 'setKeepAlive');
    await whileHearing(url, () => Promise.resolve());
    const calls = keptAlive.mock.calls.map(([isOn]) => isOn);
    keptAlive.mockRestore();
    assert.deepEqual(calls, [true]);
  });
});

/** The environment of a copy whose first workspace is made from the fixtures' team file. */
function makeCopyEnv(url: string): Record<string, string> {
  const root = folder();
  return { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url, PORT: '0' };
}

test('a sync with the tracker tells the workspace', async () => {
  await withDatabase(async (url) => {
    const { services, db, changes } = await wire(makeCopyEnv(url), new KeptReports());
    await services.workspace.remove({ by: 'copy key', name: services.workspace.held()?.name ?? '' });
    await services.workspace.welcome(makeNewcomer());
    await changes.open();
    const synced = toldOnce(changes, services.workspace.held()?.id ?? '');
    await services.plan.refresh();
    const told = await synced;
    await changes.close();
    await db.destroy();
    assert.equal(told, null);
  });
}, 120_000);

test('a server told to stop ends its open streams itself, and closes', async () => {
  await withDatabase(async (url) => {
    const streams: EventReader[] = [];
    const events: unknown[] = [];
    const { code } = await servedUntilStopped([], makeCopyEnv(url), async (port) => {
      const base = `http://127.0.0.1:${String(port)}`;
      const headers = { 'Content-Type': 'application/json', Origin: base };
      const body = JSON.stringify({ name: 'Dana' });
      const entered = await fetch(`${base}/api/who`, { method: 'POST', headers, body });
      const cookie = cookieHeader(cookiesSet(entered.headers.get('set-cookie') ?? ''));
      const stream = new EventReader(await fetch(`${base}/api/changes`, { headers: { Cookie: cookie } }));
      events.push((await stream.next())?.['event']);
      streams.push(stream);
    });
    events.push(await streams[0]?.next());
    assert.deepEqual([code, events], [0, ['now', null]]);
  });
}, 120_000);
