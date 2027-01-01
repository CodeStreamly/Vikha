// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What was taken in from a calendar read at once with the moment it was read, so a reading taken in meanwhile by another
 * server is seen whole or not at all.
 *
 * @remarks
 * The database is a stand-in; the statement on a real one is in `test/integration/takenEvents.test.ts`.
 */
import assert from 'node:assert/strict';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import type { CalendarTaken } from '../../src/application/ports.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbTakenEvents } from '../../src/infrastructure/database/takenEvents.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** What stands beside a calendar's row where nothing was taken in from it. */
const NO_EVENT = { event: null, person: null, off: null };

/** The calendar as a row of what is asked names it: read at this minute, no event beside it. */
const READ = { read_at: '2026-12-03 14:05:00', moment: 1_796_306_700, ...NO_EVENT };

/** What the store makes of these rows, and how many statements it asked. */
async function takenOf(rows: UnknownRow[]): Promise<readonly [CalendarTaken | null, number]> {
  const { db, asked } = scriptedDatabase(() => rows);
  const taken = await new DbTakenEvents(db, scopeFor('workspace-1')).taken('team-calendar');
  return [taken, asked.length];
}

test('the moment of the reading and the events taken in are read in one statement', async () => {
  const event = { event: 'a', person: 'dev-1', off: 'off-1' };
  assert.deepEqual(await takenOf([{ ...READ, ...event }]), [
    { at: '2026-12-03T14:05', moment: READ.moment, events: [event] },
    1,
  ]);
});

test('a calendar read with nothing taken in holds no event; one never read is none', async () => {
  const [empty] = await takenOf([READ]);
  assert.deepEqual([empty?.events, await takenOf([])], [[], [null, 1]]);
});
