// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces on a real PostgreSQL: the first one is kept once and read back on every start, its tokens sealed
 * with the copy's key; the copy keeps its mark once it has had one, and a delete takes every row of the workspace's
 * data and nothing of the copy's own.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { DbTeam } from '../../src/infrastructure/database/team.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { keptCalendar } from '../../src/domain/connectedCalendar.ts';
import { madeDraft, type Workspace, type WorkspaceDraft } from '../../src/domain/workspace.ts';
import {
  makeWorkspaceChanging,
  makeKey,
  makeTeamToml,
  makeWorkspaceDraft,
  makeWorkspaceSecrets,
  makeWorkspaceSettings,
} from '../workspaces.ts';
import { makeConnected } from '../connecting.ts';
import { makeNewcomer } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { withMigrated } from './databases.ts';
import { whileAcmeIsKept } from './startedBeside.ts';

/** Keep the draft as the first workspace of an empty copy; fails when the copy already held one. */
async function keptFirst(store: DbWorkspaces, draft: WorkspaceDraft = makeWorkspaceDraft()): Promise<Workspace> {
  const kept = await store.keepFirst(draft);
  assert.notEqual(kept, null);
  return kept ?? { id: '', address: '', ...draft };
}

test('the first workspace is kept once; a later start reads it back over a new connection', async () => {
  await withMigrated(async (db, url) => {
    const kept = await keptFirst(new DbWorkspaces(db, new Sealer(makeKey())));
    const again = connect(url);
    const store = new DbWorkspaces(again, new Sealer(makeKey()));
    const [second, read] = [await store.keepFirst(makeWorkspaceDraft({ name: 'Lumen Works' })), await store.first()];
    await again.destroy();
    const { rows } = await sql<{ count: string }>`SELECT count(*)::text AS count FROM workspaces`.execute(db);
    assert.deepEqual(
      [second, read, { ...kept, id: '' }, rows],
      [null, kept, { ...makeWorkspaceDraft(), id: '', address: 'acme' }, [{ count: '1' }]],
    );
  });
});

test('AC1: a copy’s first is kept at the address asked for; a copy holds any while one is kept, also beside a deleted first', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const isHeld = await store.holdsAny();
    const first = await store.keepFirst(makeWorkspaceDraft(), 'lumen');
    await store.keepBeside(makeWorkspaceDraft({ name: 'Lumen Works' }), null);
    await store.wipe(first?.id ?? '');
    assert.deepEqual(
      [isHeld, first?.address, await store.first(), await store.holdsAny()],
      [false, 'lumen', null, true],
    );
  });
});

test('a copy that never held a workspace has none and no mark; keeping its first marks it', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const before = [await store.first(), await store.hadOne()];
    await keptFirst(store);
    assert.deepEqual([before, await store.hadOne()], [[null, false], true]);
  });
});

test('the tokens are kept sealed, never as they are', async () => {
  await withMigrated(async (db) => {
    await keptFirst(new DbWorkspaces(db, new Sealer(makeKey())));
    const { rows } = await sql<{
      secrets: string;
      settings: unknown;
    }>`SELECT secrets, settings FROM workspaces`.execute(db);
    const [row] = rows;
    assert.deepEqual(
      [
        row?.secrets.includes('token-1'),
        JSON.stringify(row?.settings).includes('token-1'),
        row?.secrets.split('.').length,
      ],
      [false, false, 3],
    );
  });
});

test('#427 AC1: the calendar an account connected is read back whole, its key sealed with the other tokens', async () => {
  await withMigrated(async (db) => {
    const settings = makeWorkspaceSettings({ timeOff: { calendarId: '', connected: makeConnected() } });
    const draft = makeWorkspaceDraft({ settings, secrets: makeWorkspaceSecrets({ calendarKey: 'key-1' }) });
    await keptFirst(new DbWorkspaces(db, new Sealer(makeKey())), draft);
    const kept = await new DbWorkspaces(db, new Sealer(makeKey())).first();
    const { rows } = await sql<{ row: string }>`SELECT workspaces::text AS row FROM workspaces`.execute(db);
    assert.deepEqual(kept && keptCalendar(kept), { connected: makeConnected(), key: 'key-1' });
    assert.deepEqual(
      rows.map(({ row }) => row.includes('key-1')),
      [false],
    );
  });
});

test('a workspace with no tokens keeps none', async () => {
  await withMigrated(async (db) => {
    const draft = makeWorkspaceDraft({ secrets: makeWorkspaceSecrets({ trackerToken: '' }) });
    const kept = await keptFirst(new DbWorkspaces(db, new Sealer(makeKey())), draft);
    const { rows } = await sql<{ secrets: string | null }>`SELECT secrets FROM workspaces`.execute(db);
    assert.deepEqual([kept.secrets, rows], [{ trackerToken: '', timeOffAddress: '' }, [{ secrets: null }]]);
  });
});

test('a calendar key there but not set counts as no token', async () => {
  await withMigrated(async (db) => {
    const secrets = makeWorkspaceSecrets({ trackerToken: '', calendarKey: undefined });
    await keptFirst(new DbWorkspaces(db, new Sealer(makeKey())), makeWorkspaceDraft({ secrets }));
    const { rows } = await sql<{ secrets: string | null }>`SELECT secrets FROM workspaces`.execute(db);
    assert.deepEqual(rows, [{ secrets: null }]);
  });
});

test('tokens sealed with another key stop the start', async () => {
  await withMigrated(async (db) => {
    await keptFirst(new DbWorkspaces(db, new Sealer(makeKey(1))));
    const refused = await new DbWorkspaces(db, new Sealer(makeKey(2))).first().then(
      () => new Error('kept'),
      (error: unknown) => error,
    );
    assert.ok(refused instanceof Error);
    assert.match(
      refused.message,
      /^the workspace's tokens were sealed with another key: put back the copy's key \(VIKHA_KEY, or the file at VIKHA_KEY_FILE\) it was made with$/u,
    );
    assert.equal(String(refused.cause), 'Error: the sealed text was changed, or sealed with another key');
  });
});

test('a first workspace kept while another caller keeps one waits for it and keeps nothing', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const keeping = await whileAcmeIsKept(db, () => store.keepFirst(makeWorkspaceDraft({ name: 'Lumen Works' })));
    assert.deepEqual([await keeping.done, (await store.first())?.name], [null, 'Acme']);
  });
});

test('a team kept in the workspace is read back as the team, and a workspace without one has nobody', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const { id } = await keptFirst(store);
    const before = await new DbTeam(db, id).read();
    await store.keepTeam(id, makeTeamToml());
    const after = await new DbTeam(db, id).read();
    const again = await store.first();
    assert.deepEqual(
      [
        before.members,
        after.timezone,
        after.members.map((member) => [member.id, member.weekHours]),
        again?.settings.team,
      ],
      [[], 'Europe/Kyiv', [['dev-1', 30]], makeTeamToml()],
    );
  });
});

test('a workspace that has an owner keeps it: a second owner is refused and nothing changes', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const { id } = await keptFirst(store, makeWorkspaceDraft());
    const kept = [await store.keepOwner(id, makeEmail('Pat')), await store.keepOwner(id, makeEmail('Dana'))];
    assert.deepEqual([kept, (await store.first())?.settings.owner], [[true, false], 'pat@acme.example']);
  });
});

test("the owner is kept in lower case beside the workspace's other settings", async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const { id } = await keptFirst(store, makeWorkspaceDraft({ settings: makeWorkspaceSettings({ origin: 'demo' }) }));
    await store.keepOwner(id, makeEmail('Pat'));
    const read = await store.first();
    assert.deepEqual(
      [read?.settings.owner, read?.settings.origin, read?.settings.tracker.projects],
      ['pat@acme.example', 'demo', ['ACME']],
    );
  });
});

test('the day a demo was caught up to is kept beside its other settings', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const settings = makeWorkspaceSettings({ origin: 'demo', madeOn: '2026-12-18', caughtUpTo: '2026-12-18' });
    const { id } = await keptFirst(store, makeWorkspaceDraft({ settings }));
    await store.change(id, (kept) =>
      makeWorkspaceChanging({ settings: { ...kept.settings, caughtUpTo: '2027-02-01' } })(kept),
    );
    const read = await store.first();
    assert.deepEqual(
      [read?.settings.caughtUpTo, read?.settings.madeOn, read?.settings.origin],
      ['2027-02-01', '2026-12-18', 'demo'],
    );
  });
});

test("a wipe deletes the workspace and every row of its data, and keeps the copy's mark and the rates", async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const { id } = await keptFirst(store);
    await sql`INSERT INTO agent_key (id, digest, workspace_id) VALUES (1, repeat('a', 64), ${id}::uuid)`.execute(db);
    await sql`INSERT INTO settings (id, value, workspace_id) VALUES (1, '{}'::jsonb, ${id}::uuid)`.execute(db);
    await sql`INSERT INTO nbu_rates (day, currency, uah_per_unit) VALUES ('2026-12-01', 'USD', 41.5)`.execute(db);
    await store.wipe(id);
    const { rows } = await sql<{ left: string }>`
      SELECT (SELECT count(*) FROM workspaces) || ',' || (SELECT count(*) FROM agent_key) || ','
        || (SELECT count(*) FROM settings) || ',' || (SELECT count(*) FROM nbu_rates) AS left`.execute(db);
    assert.deepEqual([rows[0]?.left, await store.first(), await store.hadOne()], ['0,0,0,1', null, true]);
  });
});

test("a workspace a person made is never the copy's first, also once the first was deleted and the copy restarts", async () => {
  await withMigrated(async (db, url) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const first = await keptFirst(store);
    await store.keepBeside(madeDraft({ maker: makeNewcomer(), name: 'Lumen Works' }), null);
    const whileHeld = (await store.first())?.name;
    await store.wipe(first.id);
    const again = connect(url);
    const restarted = await new DbWorkspaces(again, new Sealer(makeKey())).first();
    await again.destroy();
    assert.deepEqual([whileHeld, restarted], ['Acme', null]);
  });
});

test("a demo made beside the copy's first is never the first, also once the first was deleted and the copy restarts", async () => {
  await withMigrated(async (db, url) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const first = await keptFirst(store);
    const settings = makeWorkspaceSettings({ origin: 'demo' });
    const demo = await store.keepBeside(makeWorkspaceDraft({ name: 'Lumen Works', settings }), null);
    const whileHeld = (await store.first())?.name;
    await store.wipe(first.id);
    const again = connect(url);
    const restarted = new DbWorkspaces(again, new Sealer(makeKey()));
    const seen = [await restarted.first(), await restarted.keepFirst(makeWorkspaceDraft()), await restarted.hadOne()];
    const beside = await restarted.byId(demo.id);
    await again.destroy();
    assert.deepEqual([whileHeld, seen, beside?.name], ['Acme', [null, null, true], 'Lumen Works']);
  });
});

test('once every workspace was deleted, the next one kept as the first is the first', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const { id } = await keptFirst(store);
    await store.wipe(id);
    const next = await keptFirst(store, makeWorkspaceDraft({ name: 'Lumen Works' }));
    await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), null);
    assert.deepEqual([await store.first(), next.name], [next, 'Lumen Works']);
  });
});

test("deleting a workspace beside the copy's first leaves the first as it was", async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const first = await keptFirst(store);
    const { id } = await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), null);
    await store.wipe(id);
    assert.deepEqual([await store.first(), await store.byId(id)], [first, null]);
  });
});

test('a workspace is the only one until another is kept beside it, and again once that one is deleted', async () => {
  await withMigrated(async (db) => {
    const store = new DbWorkspaces(db, new Sealer(makeKey()));
    const first = await keptFirst(store);
    const said = [await store.isOnly(first.id)];
    const studio = await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), null);
    said.push(await store.isOnly(first.id), await store.isOnly(studio.id));
    await store.wipe(studio.id);
    said.push(await store.isOnly(first.id));
    assert.deepEqual(said, [true, false, false, true]);
  });
});
