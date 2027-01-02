// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links to a file on a real PostgreSQL as the app's role: each taken once, by one of two at once and never after its
 * time, gone with the client and the workspace it was asked through, and a line in that workspace's history.
 *
 * @remarks
 * The moments are given, so nothing waits: a link made at `NOW` ends ten minutes later.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { FileLink } from '../../src/application/fileLinkPorts.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { DbFileLinks } from '../../src/infrastructure/database/fileLinks.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { wipeRows } from '../../src/infrastructure/database/workspaceWipe.ts';
import { CALLBACK, makeEmail, RESOURCE } from '../factories.ts';
import { makeFileLink } from '../fileLinks.ts';
import { digestOf } from '../inviting.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';
import { untilWaiting } from './waiting.ts';

/** When the links are made, when they end, and since when the files of everything are remembered. */
const TIMES = { now: 1_800_000_000, until: 1_800_000_600, remembered: 1_799_913_600 };

/** A link asked for with the key of this workspace, unless changed. */
function makeKeyed(workspace: string, over: Partial<FileLink> = {}): FileLink {
  return makeFileLink({ workspace, grant: null, key: digestOf('key'), ...over });
}

/** A client let in to this workspace: its grant's id. */
async function grantIn(db: Kysely<Database>, workspace: string): Promise<string> {
  const [client, grant, scope] = [randomUUID(), randomUUID(), scopeFor(workspace)];
  await sql`insert into agent_clients (id, name, redirect_uris, workspace_id)
    values (${client}, 'Acme Agent', array[${CALLBACK}], ${scope})`.execute(db);
  await sql`insert into agent_grants (id, agent_client_id, rights, resource, workspace_id)
    values (${grant}, ${client}, 'read', ${RESOURCE}, ${scope})`.execute(db);
  return grant;
}

/** How many links are kept. */
async function countKept(db: Kysely<Database>): Promise<number | undefined> {
  return (await sql<{ kept: number }>`select count(*)::int as kept from file_links`.execute(db)).rows[0]?.kept;
}

test('AC3: a link gives back what it is to once, until its ten minutes are over', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const links = new DbFileLinks(db);
    const [asked, late] = [
      makeFileLink({ workspace: acme, of: 'project', project: 'site', grant: await grantIn(db, acme) }),
      makeKeyed(acme, { of: 'everything' }),
    ];
    await links.keep(digestOf('one'), asked, TIMES);
    await links.keep(digestOf('two'), late, TIMES);
    const taken = [await links.take(digestOf('one'), TIMES.until - 1), await links.take(digestOf('one'), TIMES.now)];
    const ended = [await links.take(digestOf('two'), TIMES.until), await links.take(digestOf('none'), TIMES.now)];
    assert.deepEqual(
      [taken, ended],
      [
        [asked, null],
        [null, null],
      ],
    );
    assert.deepEqual(await links.take(digestOf('two'), TIMES.until - 1), late);
  });
});

test('AC2: of two who open a link at once, the second waits for the first and is given nothing', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const link = makeKeyed(acme);
    await new DbFileLinks(db).keep(digestOf('one'), link, TIMES);
    const second = Promise.withResolvers<FileLink | null>();
    const first = await db.transaction().execute(async (trx) => {
      const taken = await new DbFileLinks(trx).take(digestOf('one'), TIMES.now);
      second.resolve(new DbFileLinks(db).take(digestOf('one'), TIMES.now));
      await untilWaiting(trx);
      return taken;
    });
    assert.deepEqual([first, await second.promise], [link, null]);
  });
});

test('AC3: links that ended are dropped as the next one is kept, in every workspace, and the rest stay', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const links = new DbFileLinks(db);
    await links.keep(digestOf('one'), makeKeyed(acme), TIMES);
    await links.keep(digestOf('two'), makeKeyed(lumen), { ...TIMES, until: TIMES.until + 1 });
    await links.keep(digestOf('three'), makeKeyed(acme), { ...TIMES, now: TIMES.until, until: TIMES.until + 600 });
    const { rows } = await sql`select digest from file_links order by expires_at`.execute(db);
    assert.deepEqual(rows, [{ digest: digestOf('two') }, { digest: digestOf('three') }]);
  });
});

test('AC3: a link goes with the grant it was asked through, and with its workspace', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [links, grant] = [new DbFileLinks(db), await grantIn(db, acme)];
    await links.keep(digestOf('one'), makeFileLink({ workspace: acme, grant }), TIMES);
    await links.keep(digestOf('two'), makeKeyed(acme), TIMES);
    await links.keep(digestOf('three'), makeKeyed(lumen), TIMES);
    await sql`delete from agent_grants where id = ${grant}::uuid`.execute(db);
    const ungranted = await countKept(db);
    await db.transaction().execute((trx) => wipeRows(trx, acme));
    assert.deepEqual([ungranted, await countKept(db)], [2, 1]);
  });
});

test('a link is refused that names no project for a project, one for another file, or nobody who asked', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const links = new DbFileLinks(db);
    const kept = (over: Partial<FileLink>): Promise<void> => links.keep(digestOf('one'), makeKeyed(acme, over), TIMES);
    await assert.rejects(kept({ of: 'project' }), /file_links_one_project/u);
    await assert.rejects(kept({ project: 'site' }), /file_links_one_project/u);
    await assert.rejects(kept({ key: null }), /file_links_one_asker/u);
    await kept({});
    const dump = sql`update file_links set dump_at = now()`.execute(db);
    await assert.rejects(dump, /file_links_dump_of_all/u);
    await assert.rejects(links.keep('one', makeKeyed(acme), TIMES), /file_links_digest_check/u);
  });
});

test('AC6: a copy given is a line in the history of its workspace alone', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const line = { by: makeEmail(), comment: '', summary: 'Agent on behalf of Dana: saved a copy of the workspace' };
    await new DbFileLinks(db).give({ digest: digestOf('one'), workspace: acme, dumpAt: null }, line);
    const { rows } =
      await sql`select workspace_id::text as workspace, by_person as by, summary from workspace_log`.execute(db);
    assert.deepEqual(rows, [{ workspace: acme, by: line.by, summary: line.summary }]);
  });
});

/** The moment of a file of everything given at this second since the epoch. */
const momentAt = (seconds: number): string => new Date(seconds * 1000).toISOString();

test('AC5: a file of everything given is known by its moment for a day, its link dropped after', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const [links, at] = [new DbFileLinks(db), momentAt(TIMES.now)];
    const line = { by: makeEmail(), comment: '', summary: 'Agent: saved a copy of all the data of this Vikha' };
    await links.keep(digestOf('one'), makeKeyed(acme, { of: 'everything' }), TIMES);
    const isGivenYet = await links.hasGiven(at);
    await links.give({ digest: digestOf('one'), workspace: acme, dumpAt: at }, line);
    const given = [await links.hasGiven(at), await links.hasGiven(momentAt(TIMES.now + 1))];
    await links.keep(digestOf('two'), makeKeyed(acme), {
      now: TIMES.until,
      until: TIMES.until,
      remembered: TIMES.now - 1,
    });
    const isRemembered = await links.hasGiven(at);
    await links.keep(digestOf('three'), makeKeyed(acme), { ...TIMES, now: TIMES.until, remembered: TIMES.now });
    assert.deepEqual([isGivenYet, given, isRemembered, await links.hasGiven(at)], [false, [true, false], true, false]);
  });
});

test('AC3: a link kept for a workspace deleted just before is refused in words', async () => {
  await withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    await db.transaction().execute((trx) => wipeRows(trx, acme));
    await assert.rejects(new DbFileLinks(db).keep(digestOf('one'), makeKeyed(acme), TIMES), RefusedError);
  });
});
