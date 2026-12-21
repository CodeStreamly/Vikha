// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's update channel in a real PostgreSQL (#374): the choice survives a new connection with who made it, the
 * next one replaces it, a night update may record an edge build, and the way back stops while either would be lost.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { DbChannel, DbNightLog } from '../../src/infrastructure/database/stores.ts';
import { newerThan, rollBack, withMigrated } from './databases.ts';

/** The migration that brings the channel. */
const CHANNEL = '20261220210335_update_channel.sql';

/** Roll back every migration newer than the channel's. */
async function rolledBackToChannel(db: Parameters<Parameters<typeof withMigrated>[0]>[0]): Promise<void> {
  for (const file of newerThan(CHANNEL)) await rollBack(db, file);
}

test('AC4: the channel chosen survives a new connection with who chose it, and the next choice replaces it', async () => {
  await withMigrated(async (db, url) => {
    const store = new DbChannel(db);
    const before = await store.read();
    const first = await store.keep('edge', 'Nadia');
    await store.keep('stable', 'Omar');
    const again = connect(url);
    const after = await new DbChannel(again).read();
    await again.destroy();
    assert.deepEqual(
      [
        before,
        [first.channel, first.by],
        [after?.channel, after?.by],
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/u.test(first.at),
      ],
      [null, ['edge', 'Nadia'], ['stable', 'Omar'], true],
    );
  });
});

test('the schema refuses a channel that is neither Stable nor Edge, and a choice made by nobody', async () => {
  await withMigrated(async (db) => {
    await assert.rejects(
      sql`insert into update_channels (id, channel, chosen_by) values (1, 'beta', 'Nadia')`.execute(db),
      /update_channels_channel_check/u,
    );
    await assert.rejects(new DbChannel(db).keep('edge', ''), /update_channels_chosen_by_check/u);
  });
});

test('AC3: a night update of an edge build is recorded, and a tag that is neither a release nor an edge build is not', async () => {
  await withMigrated(async (db) => {
    const log = new DbNightLog(db);
    await log.keep({ version: 'edge-def5678', at: '2026-12-17T03:10' });
    await assert.rejects(log.keep({ version: 'edge', at: '2026-12-17T03:10' }), /night_updates_version_check/u);
    await assert.rejects(log.keep({ version: 'edge-XYZ1234', at: '2026-12-17T03:10' }), /night_updates_version_check/u);
    assert.deepEqual(await log.last(), { version: 'edge-def5678', at: '2026-12-17T03:10' });
  });
});

test('the way back stops while a choice is kept or an edge build was the last night update, and changes nothing', async () => {
  await withMigrated(async (db) => {
    await new DbChannel(db).keep('edge', 'Nadia');
    await rolledBackToChannel(db);
    await assert.rejects(rollBack(db, CHANNEL), {
      message: "update_channels keeps a person's choice of channel; it would be lost",
    });
    await sql`delete from update_channels`.execute(db);
    await new DbNightLog(db).keep({ version: 'edge-def5678', at: '2026-12-17T03:10' });
    await assert.rejects(rollBack(db, CHANNEL), {
      message: 'night_updates records a night update of an edge build; the narrow check could not hold it',
    });
    assert.deepEqual(await new DbNightLog(db).last(), { version: 'edge-def5678', at: '2026-12-17T03:10' });
  });
}, 120_000);
