// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a workspace took in from its calendars on a real PostgreSQL (#427): each event once for each person, with the
 * time off that began with it; two servers at once, each workspace apart, and what the way back refuses.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql } from 'kysely';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import type { TakenIn } from '../../src/domain/takingIn.ts';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbTakenEvents } from '../../src/infrastructure/database/takenEvents.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { readAt } from '../calendars.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';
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

/** The migration that keeps when the calendar was read. */
const READ_AT = '20261223135644_calendar_read_at.sql';

/** The migration that takes the calendar's events in. */
const FROM_CALENDAR = '20261223130354_time_off_from_calendar.sql';

/** The calendar read. */
const KEY = 'team-calendar';

/** An event of Dana's taken in as time off that waits, unless another is named. */
function makeTaken(event: string, over: Partial<TakenIn> = {}): TakenIn {
  const step = {
    ...makeTimeOffChange('timeOff.ask', { summary: 'Came from the team calendar' }),
    ...{ at: '2026-12-03T14:05', kind: 'cameFromCalendar' as const },
  };
  return { event, person: 'dev-1', off: { off: makeKeptTimeOff({ source: 'calendar' }), step }, ...over };
}

/** When the calendar was read. */
const AT = readAt();

/** The names of the events taken in from the calendar; null when it was never read. */
async function namesOf(store: DbTakenEvents, key = KEY): Promise<string[] | null> {
  return (await store.taken(key))?.events.map(({ event }) => event) ?? null;
}

test('AC2 AC4: a calendar was never read until it is, then what was taken in is kept with its time off and history', async () => {
  await withWorkspace(async (db) => {
    const [store, timeOff] = [new DbTakenEvents(db, COPY_WORKSPACE), new DbTimeOff(db, COPY_WORKSPACE)];
    const before = await store.taken(KEY);
    await store.take(KEY, [], AT);
    const empty = await store.taken(KEY);
    const { id } = await timeOff.add({
      off: makeKeptTimeOff({ from: '2026-12-01' }),
      step: { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' },
    });
    await store.take(KEY, [makeTaken('a'), makeTaken('b', { off: id })], readAt('2026-12-03T14:20'));
    const { at, events = [] } = (await store.taken(KEY)) ?? {};
    assert.deepEqual([before, empty, await store.taken('another')], [null, { ...AT, events: [] }, null]);
    assert.deepEqual(
      [at, events.map(({ event }) => event), events.find(({ event }) => event === 'b')],
      ['2026-12-03T14:20', ['a', 'b'], { event: 'b', person: 'dev-1', off: id }],
    );
    const kept = (await timeOff.all()).map(({ source, state, log }) => [
      source,
      state,
      log.map(({ summary, kind }) => [summary, kind]),
    ]);
    assert.deepEqual(kept, [
      [null, 'asked', [['told by the page', undefined]]],
      ['calendar', 'asked', [['Came from the team calendar', 'cameFromCalendar']]],
    ]);
  });
});

test('AC2: of two servers that read one calendar at once, the second leaves out what the first took in', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTakenEvents(db, COPY_WORKSPACE);
    const both = [makeTaken('a'), makeTaken('b')];
    await Promise.all([store.take(KEY, both.slice(0, 1), AT), store.take(KEY, both, AT)]);
    const kept = await new DbTimeOff(db, COPY_WORKSPACE).all();
    assert.deepEqual([(await namesOf(store))?.length, kept.length], [2, 2]);
  });
});

test('of two readings of one calendar the older, kept second, brings nothing in and leaves the later as it was', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTakenEvents(db, COPY_WORKSPACE);
    const later = readAt('2026-12-03T14:05', AT.moment + 30);
    await store.take(KEY, [], later);
    await store.take(KEY, [makeTaken('a')], AT);
    const kept = await new DbTimeOff(db, COPY_WORKSPACE).all();
    assert.deepEqual([await store.taken(KEY), kept], [{ ...later, events: [] }, []]);
  });
});

test('a calendar read before the minute was kept has neither it nor the moment, and gets them at its next reading', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTakenEvents(db, COPY_WORKSPACE);
    await store.take(KEY, [makeTaken('a')], AT);
    for (const file of [...newerThan(READ_AT), READ_AT]) await rollBack(db, file);
    for (const file of [READ_AT, ...newerThan(READ_AT).reverse()]) await runFile(db, join(MIGRATIONS, file));
    const [before, next] = [await store.taken(KEY), readAt('2026-12-03T14:20')];
    await store.take(KEY, [], next);
    const after = await store.taken(KEY);
    assert.deepEqual([before?.at, before?.moment, before?.events.length], [null, null, 1]);
    assert.deepEqual([after?.at, after?.moment, await namesOf(store)], [next.at, next.moment, ['a']]);
  });
}, 120_000);

test('two workspaces that read one calendar take it in apart, and neither can point at the other’s time off', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbTakenEvents(db, scopeFor(acme)), new DbTakenEvents(db, scopeFor(lumen))];
    await ours.take(KEY, [makeTaken('a')], AT);
    const [kept] = await new DbTimeOff(db, scopeFor(acme)).all();
    assert.deepEqual([await namesOf(ours), await namesOf(theirs)], [['a'], null]);
    await assert.rejects(theirs.take(KEY, [makeTaken('a', { off: kept?.id ?? '' })], AT), /foreign key/u);
    assert.equal(await theirs.taken(KEY), null);
  });
});

test('a copy that holds no workspace takes nothing in', async () => {
  await withMigrated(async (db) => {
    await assert.rejects(new DbTakenEvents(db, scopeFor(null)).take(KEY, [makeTaken('a')], AT), RefusedError);
  });
});

test('one event and twenty are taken in and read in the same number of queries', async () => {
  await withWorkspace(async (db) => {
    const run = async (...names: readonly string[]): Promise<number[]> => {
      const found = names.map((name) => makeTaken(name));
      const write = await queriesOf(db, (counting) => new DbTakenEvents(counting, COPY_WORKSPACE).take(KEY, found, AT));
      const read = await queriesOf(db, (counting) => new DbTakenEvents(counting, COPY_WORKSPACE).taken(KEY));
      return [write, read];
    };
    const one = await run('first');
    assert.deepEqual(await run(...Array.from({ length: 20 }, (_, place) => `event-${String(place)}`)), one);
  });
});

test('the rollback stops once a calendar was read, and puts the rules of who decided back when none was', async () => {
  await withWorkspace(async (db) => {
    for (const file of newerThan(FROM_CALENDAR)) await rollBack(db, file);
    await sql`insert into calendars (workspace_id, calendar_key) values (${COPY_WORKSPACE}, ${KEY})`.execute(db);
    const message = 'time off was taken in from a calendar; keep this migration while any was';
    await assert.rejects(rollBack(db, FROM_CALENDAR), { message });
    await sql`delete from calendars`.execute(db);
    await rollBack(db, FROM_CALENDAR);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.calendars') is null
      and to_regclass('public.calendar_events') is null as gone`.execute(db);
    assert.deepEqual(rows, [{ gone: true }]);
  });
}, 120_000);
