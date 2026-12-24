// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The time off a workspace keeps on a real PostgreSQL (#423): each as it stands now with every step in order, moved
 * only when nobody moved it since it was opened, each workspace reading only its own, a delete of the workspace taking
 * it, what the team's calendar did in a step, and what the database itself refuses.
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff, TimeOffAction } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { ConflictError } from '../../src/domain/conflict.ts';
import { movedTimeOff, type MovedTimeOff, type TimeOffStep } from '../../src/domain/keepingTimeOff.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeDeciding, makeKeptTimeOff, makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { makeKey } from '../workspaces.ts';
import {
  COPY_WORKSPACE,
  newerThan,
  queriesOf,
  rollBack,
  twoWorkspaces,
  withMigrated,
  withWorkspace,
} from './databases.ts';

/** The migration that keeps what the team's calendar did in a step. */
const LINE_KINDS = '20261223155109_time_off_line_kinds.sql';

/** The migration that keeps time off. */
const TIME_OFF = '20261223113233_time_off.sql';

/** The step that asks for Dana's leave. */
function makeAsking(over: Partial<TimeOffStep> = {}): TimeOffStep {
  return { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05', ...over };
}

/** Time off that begins so. */
function makeBegun(over: Partial<KeptTimeOff> = {}): MovedTimeOff {
  return { off: makeKeptTimeOff(over), step: makeAsking() };
}

/** Pat's step on the time off held. */
function decided(action: TimeOffAction, sent = makeSentTimeOff()): (held: KeptTimeOff) => MovedTimeOff {
  return (held) => movedTimeOff(held, sent, makeDeciding(action));
}

test('AC1 AC6: what is asked for, approved and changed is read back as it stands, with each step in order', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTimeOff(db, COPY_WORKSPACE);
    const { id } = await store.add(makeBegun());
    await store.move({ id, seen: 1 }, decided('timeOff.approve'));
    const part = makeSentTimeOff({ to: '2026-12-07', hours: 2.5, kind: 'sick' });
    const changed = await store.move({ id, seen: 2 }, decided('timeOff.edit', part));
    const { rows } = await sql`SELECT terms_before AS terms FROM time_off_log ORDER BY position`.execute(db);
    const steps = ['timeOff.approve', 'timeOff.edit'] as const;
    const log = [makeAsking(), ...steps.map((action) => makeAsking(makeTimeOffChange(action, { by: 'pm-1' })))];
    const now = makeKeptTimeOff({
      ...{ id, to: '2026-12-07', hours: 2.5, kind: 'sick' },
      state: 'approved',
      by: 'pm-1',
    });
    assert.deepEqual([changed, await store.all()], [{ ...now, log }, [changed]]);
    const { from, to, hours, kind, note } = makeKeptTimeOff();
    assert.deepEqual(rows, [{ terms: null }, { terms: null }, { terms: { from, to, hours, kind, note } }]);
  });
});

test('#427: what the calendar did in a step is kept and read back, and a step a person made has nothing of it', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTimeOff(db, COPY_WORKSPACE);
    const [came, gone] = [
      makeAsking({ kind: 'cameFromCalendar' }),
      makeAsking({ action: 'timeOff.withdraw', kind: 'deletedInCalendar' }),
    ];
    const { id, log } = await store.add({ off: makeKeptTimeOff({ source: 'calendar' }), step: came });
    const off = makeKeptTimeOff({ source: 'calendar', state: 'withdrawn' });
    const moved = await store.move({ id, seen: 1 }, () => ({ off, step: gone }));
    const byPerson = await store.add(makeBegun({ from: '2026-12-08' }));
    assert.deepEqual([log, moved.log, byPerson.log], [[came], [came, gone], [makeAsking()]]);
    assert.deepEqual(
      (await store.all()).map((kept) => kept.log),
      [[came, gone], [makeAsking()]],
    );
  });
});

test('all of it is read by the first day, then the person', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTimeOff(db, COPY_WORKSPACE);
    await store.add(makeBegun({ person: 'pm-1' }));
    await store.add(makeBegun({ to: '2026-12-02', from: '2026-12-01', person: 'pm-1' }));
    await store.add(makeBegun());
    assert.deepEqual(
      (await store.all()).map(({ from, person }) => [from, person]),
      [
        ['2026-12-01', 'pm-1'],
        ['2026-12-07', 'dev-1'],
        ['2026-12-07', 'pm-1'],
      ],
    );
  });
});

test('time off moved since it was opened, refused by its rule or kept no more stays as it was', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTimeOff(db, COPY_WORKSPACE);
    const added = await store.add(makeBegun());
    await assert.rejects(store.move({ id: added.id, seen: 0 }, decided('timeOff.approve')), ConflictError);
    await assert.rejects(store.move({ id: added.id, seen: 1 }, decided('timeOff.decline')), RefusedError);
    await assert.rejects(store.move({ id: makeKeptTimeOff().id, seen: 0 }, decided('timeOff.approve')), ConflictError);
    assert.deepEqual(await store.all(), [added]);
  });
});

test('of two who decide at once on what waits, the second is told that it changed', async () => {
  await withWorkspace(async (db) => {
    const store = new DbTimeOff(db, COPY_WORKSPACE);
    const { id } = await store.add(makeBegun());
    const sent = makeSentTimeOff({ reason: 'We ship' });
    const both = await Promise.allSettled([
      store.move({ id, seen: 1 }, decided('timeOff.approve', sent)),
      store.move({ id, seen: 1 }, decided('timeOff.decline', sent)),
    ]);
    assert.deepEqual(both.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
    assert.equal((await store.all())[0]?.log.length, 2);
  });
});

test('two workspaces keep time off apart, and the delete of one takes its own alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbTimeOff(db, scopeFor(acme)), new DbTimeOff(db, scopeFor(lumen))];
    const { id } = await ours.add(makeBegun());
    await assert.rejects(theirs.move({ id, seen: 1 }, decided('timeOff.approve')), ConflictError);
    const before = await theirs.all();
    const kept = await theirs.add(makeBegun());
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    assert.deepEqual([before, await ours.all(), await theirs.all()], [[], [], [kept]]);
  });
});

/** What the database refuses this time off with: the constraint's name. */
async function refusedBy(db: Kysely<Database>, over: Partial<KeptTimeOff>): Promise<string> {
  try {
    await new DbTimeOff(db, COPY_WORKSPACE).add(makeBegun(over));
    return 'kept';
  } catch (error: unknown) {
    return /constraint "([^"]+)"/u.exec(String(error))?.[1] ?? String(error);
  }
}

test('the database itself refuses days out of order, hours of many days and a decision without its reason or author', async () => {
  await withWorkspace(async (db) => {
    const refused = [
      await refusedBy(db, { to: '2026-12-06' }),
      await refusedBy(db, { hours: 2 }),
      await refusedBy(db, { state: 'declined', by: 'pm-1' }),
      await refusedBy(db, { state: 'approved' }),
      await refusedBy(db, { by: 'pm-1' }),
      await refusedBy(db, { state: 'approved', source: 'calendar' }),
    ];
    const byWhom = 'time_off_decided_by_somebody';
    assert.deepEqual(refused, [
      ...['time_off_days_in_order', 'time_off_hours_of_one_day', 'time_off_reason_of_a_decline'],
      ...[byWhom, byWhom, 'kept'],
    ]);
  });
});

test('one time off and twenty are read in the same number of queries', async () => {
  await withWorkspace(async (db) => {
    const run = async (count: number): Promise<number> => {
      const store = new DbTimeOff(db, COPY_WORKSPACE);
      for (let more = 0; more < count; more += 1) await store.add(makeBegun());
      return queriesOf(db, (counting) => new DbTimeOff(counting, COPY_WORKSPACE).all());
    };
    assert.deepEqual([await run(1), await run(19)], [2, 2]);
  });
});

/** The columns of the histories now, by name. */
async function logColumns(db: Kysely<Database>): Promise<string[]> {
  const { rows } = await sql<{ name: string }>`select column_name::text as name from information_schema.columns
    where table_schema = 'public' and table_name = 'time_off_log' order by column_name`.execute(db);
  return rows.map(({ name }) => name);
}

test('#427: the rollback of what the calendar did drops that column alone and keeps every line', async () => {
  await withWorkspace(async (db) => {
    const step = makeAsking({ kind: 'cameFromCalendar', summary: 'Came from the team calendar' });
    await new DbTimeOff(db, COPY_WORKSPACE).add({ off: makeKeptTimeOff({ source: 'calendar' }), step });
    for (const file of newerThan(LINE_KINDS)) await rollBack(db, file);
    const before = await logColumns(db);
    await rollBack(db, LINE_KINDS);
    const { rows } = await sql`select summary from time_off_log`.execute(db);
    const after = await logColumns(db);
    assert.deepEqual(
      before.filter((name) => !after.includes(name)),
      ['kind'],
    );
    assert.deepEqual([after.length, rows], [before.length - 1, [{ summary: 'Came from the team calendar' }]]);
  });
}, 120_000);

test('the rollback stops while any time off is kept, one taken back too, then drops both tables', async () => {
  await withWorkspace(async (db) => {
    await new DbTimeOff(db, COPY_WORKSPACE).add(makeBegun({ state: 'withdrawn' }));
    for (const file of newerThan(TIME_OFF)) await rollBack(db, file);
    const message = "time_off holds somebody's time off; keep this migration while any exists";
    await assert.rejects(rollBack(db, TIME_OFF), { message });
    await sql`delete from time_off`.execute(db);
    await rollBack(db, TIME_OFF);
    const { rows } = await sql<{ gone: boolean }>`select to_regclass('public.time_off') is null
      and to_regclass('public.time_off_log') is null as gone`.execute(db);
    assert.deepEqual(rows, [{ gone: true }]);
  });
}, 120_000);
