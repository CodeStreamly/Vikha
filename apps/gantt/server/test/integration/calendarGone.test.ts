// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The migration that lets the team's calendar go, on a real PostgreSQL as the app's role: every time off that came from
 * it stays with its history, nothing that opened it does, and the version before, still serving, takes nothing in.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { movedTimeOff } from '../../src/domain/keepingTimeOff.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { forgetCalendars } from '../../src/infrastructure/database/forgottenCalendars.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { KeptReports } from '../serving.ts';
import { makeDeciding, makeSentTimeOff } from '../timeOff.ts';
import { makeKey, makeWorkspaceSettings } from '../workspaces.ts';
import { newerThan, rollBack, rollBackThrough, runFile, withMigrated } from './databases.ts';

/** The migration that lets the calendar go. */
const GONE = '20270101203239_team_calendar_gone.sql';

/** What the version before kept of the calendar connected, in the workspace's settings. */
const CONNECTED = {
  calendarId: 'team-off',
  connected: { account: makeEmail(), id: 'team-off', calendars: [] },
};

/** Acme as the version before kept it, its tokens sealed with this key: the calendar, and one time off it held first. */
async function planted(db: Kysely<Database>, sealer: Sealer): Promise<string> {
  await rollBackThrough(db, GONE);
  const settings = JSON.stringify({ ...makeWorkspaceSettings(), timeOff: CONNECTED });
  const secrets = sealer.seal(JSON.stringify({ trackerToken: 'token-1', timeOffAddress: '', calendarKey: 'key-1' }));
  const { rows } = await sql<{ id: string }>`
    with acme as (insert into workspaces (name, address, settings, secrets)
        values ('Acme', 'acme', ${settings}::jsonb, ${secrets}) returning id),
      read as (insert into calendars (workspace_id, calendar_key) select id, 'team-off' from acme returning *),
      away as (insert into time_off (workspace_id, person, first_day, last_day, kind, note, state, reason, asked_on, source)
        select id, 'dev-1', '2026-12-07', '2026-12-09', 'leave', 'Trip', 'approved', '', '2026-12-01', 'calendar'
        from acme returning *),
      told as (insert into time_off_log (workspace_id, time_off_id, position, at, by_person, action, kind, summary, comment)
        select workspace_id, id, 0, '2026-12-01T09:00', 'Vikha', 'timeOff.add', 'wasInCalendar', 'Was in it', ''
        from away),
      taken as (insert into calendar_events (workspace_id, calendar_id, event, person, time_off_id)
        select read.workspace_id, read.id, 'event-1', 'dev-1', away.id from read, away)
    select id::text from acme`.execute(db);
  return rows[0]?.id ?? '';
}

/** Every row of time off and of its histories, as text. */
async function keptRows(db: Kysely<Database>): Promise<string[]> {
  const { rows } = await sql<{ line: string }>`select time_off::text as line from time_off
    union all select time_off_log::text from time_off_log order by line`.execute(db);
  return rows.map(({ line }) => line);
}

/** What the migration was run over: the database, Acme in it, the key its tokens are sealed with, and its time off before. */
interface Gone {
  readonly db: Kysely<Database>;
  readonly id: string;
  readonly sealer: Sealer;
  readonly before: readonly string[];
}

/** Check Acme as the version before kept it, once the migration and every newer one have run over it. */
async function withGone(check: (gone: Gone) => Promise<void>): Promise<void> {
  await withMigrated(async (db) => {
    const sealer = new Sealer(makeKey());
    const id = await planted(db, sealer);
    const before = await keptRows(db);
    for (const file of [GONE, ...newerThan(GONE).toReversed()]) await runFile(db, join(MIGRATIONS, file));
    await check({ db, id, sealer, before });
  });
}

/** How many calendars and events of them are kept. */
async function calendarRows(db: Kysely<Database>): Promise<unknown> {
  const { rows } = await sql`select (select count(*)::int from calendars) as calendars,
    (select count(*)::int from calendar_events) as events`.execute(db);
  return rows[0];
}

test('AC2: every time off that came from the calendar stays as it was, its history too, and can be withdrawn', async () => {
  await withGone(async ({ db, id, before }) => {
    const store = new DbTimeOff(db, scopeFor(id));
    const [first] = await store.all();
    const kept = first ?? assert.fail('no time off is kept');
    const { from, to, person, state, by, log } = kept;
    assert.deepEqual([before.length, await keptRows(db)], [2, before]);
    assert.deepEqual([from, to, person, state, by], ['2026-12-07', '2026-12-09', 'dev-1', 'approved', null]);
    const gone = makeDeciding('timeOff.withdraw');
    const moved = await store.move({ id: kept.id, seen: 1 }, (held) => movedTimeOff(held, makeSentTimeOff(), gone));
    assert.deepEqual([log.map(({ kind }) => kind), moved.state], [['wasInCalendar'], 'withdrawn']);
  });
}, 120_000);

test('AC3: no id, account or key of the calendar is left once the copy has started, and the tracker token is', async () => {
  await withGone(async ({ db, id, sealer }) => {
    const forgotten = await forgetCalendars(db, sealer, new KeptReports());
    const { rows } = await sql<{
      settings: unknown;
      secrets: string;
    }>`select settings, secrets from workspaces`.execute(db);
    assert.deepEqual([forgotten, await calendarRows(db)], [1, { calendars: 0, events: 0 }]);
    assert.deepEqual(rows[0]?.settings, { ...makeWorkspaceSettings(), timeOff: { calendarId: '' } });
    assert.deepEqual(JSON.parse(sealer.open(rows[0].secrets)), {
      trackerToken: 'token-1',
      timeOffAddress: '',
    });
    assert.equal((await new DbWorkspaces(db, sealer).byId(id))?.secrets.trackerToken, 'token-1');
  });
}, 120_000);

test('AC3: a calendar the version before writes back into the settings after the migration is gone at the next start', async () => {
  await withGone(async ({ db, sealer }) => {
    await sql`update workspaces set secrets = null,
      settings = jsonb_set(settings, '{timeOff}', ${JSON.stringify(CONNECTED)}::jsonb)`.execute(db);
    await forgetCalendars(db, sealer, new KeptReports());
    const read = sql<{ settings: unknown; at: string }>`select settings, updated_at::text as at from workspaces`;
    const [once] = (await read.execute(db)).rows;
    await forgetCalendars(db, sealer, new KeptReports());
    const [again] = (await read.execute(db)).rows;
    assert.deepEqual(once?.settings, { ...makeWorkspaceSettings(), timeOff: { calendarId: '' } });
    assert.deepEqual(again, once);
  });
}, 120_000);

test('AC2: the version before, still serving, can keep no calendar, so it takes nothing in a second time', async () => {
  await withGone(async ({ db, id }) => {
    const { rows } = await sql`insert into calendars (workspace_id, calendar_key) values (${id}::uuid, 'team-off')
      on conflict (workspace_id, calendar_key) do nothing returning id`.execute(db);
    assert.deepEqual([rows, await calendarRows(db)], [[], { calendars: 0, events: 0 }]);
  });
}, 120_000);

test('its rollback lets a calendar be kept again, keeps every time off, and brings back nothing that was erased', async () => {
  await withGone(async ({ db, id, before }) => {
    for (const file of [...newerThan(GONE), GONE]) await rollBack(db, file);
    assert.deepEqual([await keptRows(db), await calendarRows(db)], [before, { calendars: 0, events: 0 }]);
    await sql`insert into calendars (workspace_id, calendar_key) values (${id}::uuid, 'team-off')`.execute(db);
    assert.deepEqual(await calendarRows(db), { calendars: 1, events: 0 });
  });
}, 120_000);
