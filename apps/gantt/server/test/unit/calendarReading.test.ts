// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the team's calendar into the time off kept (#427): the first reading and the later ones, what waits for the
 * tasks to be pulled, and a calendar that does not answer.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { readCalendar, takeIn, type CalendarSources } from '../../src/application/calendarReading.ts';
import { PlanService } from '../../src/application/refresh.ts';
import type { TimeOff } from '../../src/domain/timeOff.ts';
import { makeCalendar, makeCalendarSources, makeReading } from '../calendars.ts';
import { makeTimeOff } from '../factories.ts';
import { makePlanSources } from '../moneyServices.ts';
import { CLOCK, MemoryPayments } from '../support.ts';
import { MemoryTimeOff } from '../timeOff.ts';

/** Take these events in for Dana and Pat, the tasks pulled then and going well unless said. */
async function taking(
  from: CalendarSources,
  events: readonly TimeOff[],
  { pulledAt = '2026-12-03T13:00', hasTracker = true } = {},
): Promise<void> {
  const { team, people } = makeReading();
  const state = hasTracker ? { failure: null } : null;
  const pulls = { pulledAt: () => Promise.resolve(pulledAt), pullState: () => Promise.resolve(state) };
  await takeIn(from, events, { team, people, tasks: pulls, clock: CLOCK });
}

/** Where each time off kept stands, by its note. */
async function standing({ timeOff }: CalendarSources): Promise<string[]> {
  return (await timeOff.all()).map(({ note, state }) => `${note}: ${state}`);
}

/** The first event, and one that comes after it. */
const [FIRST, LATER] = [makeTimeOff(), makeTimeOff({ id: 'event-2', first: '2026-12-01', summary: 'Pat away' })];

test('AC4 AC2: what the calendar held first is approved, what comes later waits, and neither is taken in twice', async () => {
  const from = makeCalendarSources(makeCalendar());
  await taking(from, [FIRST]);
  await taking(from, [FIRST, LATER]);
  await taking(from, [FIRST, LATER]);
  assert.deepEqual(await standing(from), ['Vacation — Danka: approved', 'Pat away: asked']);
});

test('AC4: a calendar that held nothing when it was first read was read all the same', async () => {
  const from = makeCalendarSources(makeCalendar());
  await taking(from, []);
  await taking(from, [LATER]);
  assert.deepEqual(await standing(from), ['Pat away: asked']);
});

test('AC4: nothing is taken in before the first pull, unless there is no tracker to pull from', async () => {
  const [waiting, alone] = [makeCalendarSources(makeCalendar()), makeCalendarSources(makeCalendar())];
  await taking(waiting, [FIRST], { pulledAt: '' });
  await taking(alone, [FIRST], { pulledAt: '', hasTracker: false });
  assert.deepEqual([await standing(waiting), await standing(alone)], [[], ['Vacation — Danka: approved']]);
  await taking(waiting, [FIRST]);
  assert.deepEqual(await standing(waiting), ['Vacation — Danka: approved']);
});

test('AC6: another calendar in place of the first leaves what came from it, and its own events are its first', async () => {
  const from = makeCalendarSources(makeCalendar());
  await taking(from, [FIRST]);
  await taking({ ...from, calendar: { ...from.calendar, key: 'another' } }, [LATER]);
  assert.deepEqual(await standing(from), ['Vacation — Danka: approved', 'Pat away: approved']);
});

test('AC5: a calendar that does not answer is told in a note, and without one nothing is read or told', async () => {
  const away = { ...makeCalendar(), events: () => Promise.reject(new Error('its address did not answer')) };
  const notes = ['Time off calendar not read: its address did not answer'];
  assert.deepEqual(await readCalendar(makeCalendarSources(away)), { events: null, notes });
  assert.deepEqual(
    [await readCalendar(null), await readCalendar(undefined)],
    Array(2).fill({ events: null, notes: [] }),
  );
});

test('AC2 AC5: the plan holds what was taken in, and keeps it when the calendar no longer answers', async () => {
  const timeOff = new MemoryTimeOff();
  const from = makeCalendarSources(makeCalendar(FIRST), timeOff);
  const sources = { ...makePlanSources(new MemoryPayments()), timeOff };
  const away = { ...from.calendar, events: () => Promise.reject(new Error('down')) };
  const shown = async (calendar: CalendarSources): Promise<unknown> => {
    const { plan, notes } = await new PlanService({ ...sources, calendar }).last();
    return [
      plan.timeOff.filter((off) => off.source === 'calendar').length,
      notes.some((note) => note.endsWith('down')),
    ];
  };
  assert.deepEqual(
    [await shown(from), await shown({ ...from, calendar: away })],
    [
      [1, false],
      [1, true],
    ],
  );
});
