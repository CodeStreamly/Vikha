// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The changes told and heard on a real PostgreSQL: every write in a workspace tells it, a write undone tells nothing,
 * a sync with the tracker tells it, a lost connection is opened again, and a server told to stop ends its streams.
 *
 * @remarks
 * What a write told is counted by telling another workspace after it, on the same channel: PostgreSQL hands the
 * notifications over in the order they were committed, so once that one is heard, the write's own have been.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';
import { workspaceMember, type CostAction } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test, vi } from 'vitest';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { changing, DbChanges, listenerAt, tellChanged } from '../../src/infrastructure/database/changes.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { DbSettings } from '../../src/infrastructure/database/stores.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { wire } from '../../src/wiring.ts';
import { EventReader } from '../changing.ts';
import { makeNewcomer } from '../copying.ts';
import {
  CALLBACK,
  makeEmail,
  makeGrant,
  makeIssuedCode,
  makeLogEntry,
  makeReceipt,
  makeStoredFee,
} from '../factories.ts';
import { digestOf, makeSentInvitation } from '../inviting.ts';
import { makeKnown, makeProjectStep } from '../projects.ts';
import { folder, KeptReports, servedUntilStopped } from '../serving.ts';
import { cookieHeader, cookiesSet } from '../signingIn.ts';
import { FIXTURES, importedDoc } from '../support.ts';
import { makeKey, makeTeamToml, makeWorkspaceDraft } from '../workspaces.ts';
import { twoWorkspaces, withDatabase, withMigrated } from './databases.ts';
import { heldBy, workspaceTables } from './quillbrook.ts';

/** The workspace table nothing a page shows is read from: a write in it tells nothing. */
const SILENT = ['agent_key'];

/** A write in a workspace, by what it does. */
type Write = readonly [string, () => Promise<unknown>];

/** Let a client in as its code is exchanged, its registering and its code telling nothing themselves; the grant's id. */
async function letIn(agents: DbAgentAccess): Promise<string> {
  const [client, grant] = [randomUUID(), randomUUID()];
  await agents.addClient({ id: client, name: 'Acme Agent', redirectUris: [CALLBACK] });
  await agents.keepCode(makeIssuedCode({ client }));
  const token = { digest: 'b'.repeat(64), grant, kind: 'access', expiresAt: 1_800_003_600 } as const;
  await agents.redeem('a'.repeat(64), makeGrant({ id: grant, client }), [token]);
  return grant;
}

/** The id of the one client let in. */
async function grantIn(agents: DbAgentAccess): Promise<string> {
  return (await agents.connections())[0]?.grant ?? '';
}

/** The writes of the workspace's projects, and an invitation into it. */
function namesAndInvitations(db: Kysely<Database>, id: string): Write[] {
  const projects = new DbProjects(db, scopeFor(id));
  const changed = { project: makeKnown({ code: 'WEB' }), step: makeProjectStep() };
  return [
    ['projects learned', () => projects.keep(() => [makeKnown()])],
    ['project renamed', () => projects.change({ id: 'acmewebsite', seen: 0 }, () => changed)],
    ['invitation', () => new DbInvitations(db).send(id, makeSentInvitation('one'))],
    ['invitation used', () => new DbInvitations(db).redeem(digestOf('one'), 1_900_000_000)],
  ];
}

/** Every write the stores make of what a page shows of the workspace, in an order in which each one can be made. */
function writesIn(db: Kysely<Database>, id: string): Write[] {
  const scope = scopeFor(id);
  const [payments, costs] = [new DbPayments(db, scope), new DbCosts(db, scope)];
  const [settings, workspaces] = [new DbSettings(db, scope), new DbWorkspaces(db, new Sealer(makeKey()))];
  const agents = new DbAgentAccess(db, scope);
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'member' });
  const step = (action: CostAction): ReturnType<typeof makeLogEntry<CostAction>> =>
    makeLogEntry(action, { comment: 'bank' });
  const received = makeLogEntry('receipt.add', { comment: 'bank' });
  const entry = { by: makeEmail(), comment: '', summary: 'Renamed' };
  const renamed = { id, address: 'acme', ...makeWorkspaceDraft({ name: 'Acme Works' }) };
  return [
    ['owner', () => workspaces.keepOwner(id, makeEmail())],
    ['team', () => workspaces.keepTeam(id, makeTeamToml())],
    ['caught up', () => workspaces.keepCaughtUp(id, '2026-12-03')],
    ['workspace', () => workspaces.keepChange(renamed, entry)],
    ['member', () => new DbMembers(db).keep(id, { member, by: makeEmail('nadia'), note: '' })],
    ['settings', () => settings.keep('{"motto": "Ship it"}', null)],
    ['import', () => payments.load(importedDoc(), '2026-12-01T10:00')],
    ['receipts', () => payments.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], received)],
    ['cost', () => costs.keep(makeStoredFee(), step('cost.add'), 0)],
    ['cost deleted', () => costs.remove({ id: 'CO-001', seen: 1 }, step('cost.delete'))],
    ['cost restored', () => costs.restore({ id: 'CO-001', seen: 2 }, step('cost.restore'))],
    ['client let in', () => letIn(agents)],
    ['client’s rights', async () => agents.setRights(await grantIn(agents), 'propose')],
    ['client disconnected', async () => agents.revokeGrant(await grantIn(agents))],
    ...namesAndInvitations(db, id),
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

test('AC1: every write in a workspace tells it once, and no table a page is read from is without such a write', async () => {
  await withMigrated(async (db, url) => {
    await whileHearing(url, async (changes) => {
      const ids = await twoWorkspaces(db);
      const writes = writesIn(db, ids[0]);
      const [told, touched]: [[string, number][], Set<string>] = [[], new Set()];
      for (const [name, write] of writes) {
        const before = await heldBy(db, ids[0]);
        told.push([name, await timesTold({ db, changes }, ids, write)]);
        for (const table of changedTables(before, await heldBy(db, ids[0]))) touched.add(table);
      }
      assert.deepEqual(
        told,
        writes.map(([name]) => [name, 1]),
      );
      const tables = [...(await workspaceTables(db)), 'workspaces'];
      assert.deepEqual([...touched, ...SILENT].sort(), tables.sort());
    });
  });
}, 120_000);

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
      const agents = new DbAgentAccess(db, scopeFor(ids[0]));
      let grant = '';
      await timesTold({ db, changes }, ids, async () => (grant = await letIn(agents)));
      assert.equal(await timesTold({ db, changes }, ids, () => agents.used(grant, 1_800_000_600)), 0);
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
