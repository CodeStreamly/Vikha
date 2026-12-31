// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the team's calendar into the time off kept (#427): the first reading and the later ones, the requests that
 * follow their events, what waits for the tasks to be pulled, and a calendar that does not answer.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { begunBy, readCalendar, takeIn, type CalendarSources } from '../../src/application/calendarReading.ts';
import { PlanService } from '../../src/application/refresh.ts';
import type { TimeOff } from '../../src/domain/timeOff.ts';
import { makeCalendar, makeCalendarSources, makeReading, MemoryTakenEvents, readAt } from '../calendars.ts';
import { makeTimeOff } from '../factories.ts';
import { makePlanSources } from '../moneyServices.ts';
import { CLOCK, MemoryPayments } from '../support.ts';
import { makeKeptTimeOff, makeTimeOffChange, MemoryTimeOff } from '../timeOff.ts';

/** Take these events in for Dana and Pat, the tasks pulled then and going well unless said. */
async function taking(
  from: CalendarSources,
  events: readonly TimeOff[] | null,
  { pulledAt = '2026-12-03T13:00', hasTracker = true, when = readAt() } = {},
): Promise<void> {
  const { team, people } = makeReading();
  const state = hasTracker ? { source: 'Board', failure: null } : null;
  const pulls = { pulledAt: () => Promise.resolve(pulledAt), pullState: () => Promise.resolve(state) };
  await takeIn(from, { events, notes: [], ...when }, { team, people, tasks: pulls });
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
  await taking(from, null);
  const unread = await from.taken.taken('team-calendar');
  await taking(from, []);
  const read = await from.taken.taken('team-calendar');
  await taking(from, [LATER]);
  assert.deepEqual([unread, read, await standing(from)], [null, { ...readAt(), events: [] }, ['Pat away: asked']]);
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

test('AC5: a calendar that does not answer is told in a note', async () => {
  const away = { ...makeCalendar(), events: () => Promise.reject(new Error('its address did not answer')) };
  const notes = ['Time off calendar not read: its address did not answer'];
  const when = readAt();
  assert.deepEqual(
    [await readCalendar(away, when), await readCalendar(makeCalendar(FIRST), when)],
    [
      { events: null, notes, ...when },
      { events: [FIRST], notes: [], ...when },
    ],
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

test('AC4: what a first reading would begin is counted before it, and is nothing once the calendar was read', async () => {
  const from = makeCalendarSources(makeCalendar(FIRST, LATER, makeTimeOff({ id: 'event-3', summary: 'Team lunch' })));
  const reading = { ...makeReading(), clock: CLOCK };
  const before = await begunBy(from, reading);
  const isUnread = (await from.taken.taken(from.calendar.key)) === null;
  await taking(from, [FIRST]);
  assert.deepEqual([before, isUnread, await begunBy(from, reading)], [2, true, 0]);
});

test('AC4: days kept in Vikha already are not counted among what a first reading would begin', async () => {
  const [dana, pats] = [makeTimeOff({ first: '2026-12-07', last: '2026-12-09' }), LATER];
  const from = makeCalendarSources(makeCalendar(dana, pats), new MemoryTimeOff(makeKeptTimeOff()));
  assert.equal(await begunBy(from, { ...makeReading(), clock: CLOCK }), 1);
});

test('AC4: a calendar read before is taken in also when the tasks are to be pulled anew', async () => {
  const from = makeCalendarSources(makeCalendar());
  await taking(from, []);
  await taking(from, [LATER], { pulledAt: '' });
  assert.deepEqual(await standing(from), ['Pat away: asked']);
});

test('AC5: how the calendar was last read is told without reading it again, and is nothing without one', async () => {
  let reads = 0;
  const counted = { ...makeCalendar(), events: () => ((reads += 1), Promise.reject(new Error('down'))) };
  const sources = { ...makePlanSources(new MemoryPayments()), timeOff: new MemoryTimeOff() };
  const plans = new PlanService({ ...sources, calendar: makeCalendarSources(counted) });
  const down = { syncedAt: null, why: 'down', unwritten: 0 };
  assert.deepEqual([await plans.calendarState(), await plans.calendarState(), reads], [down, down, 1]);
  assert.equal(await new PlanService({ ...sources, calendar: null }).calendarState(), null);
});

/** Pat's event of 7 to 9 Dec 2026, which came after the calendar was first read. */
const PATS = makeTimeOff({ id: 'pats', summary: 'Pat away', first: '2026-12-07', last: '2026-12-09' });

/** A calendar read twice, Pat's request taken in from {@link PATS} at the second reading, over this store. */
async function requested(timeOff = new MemoryTimeOff()): Promise<CalendarSources> {
  const from = makeCalendarSources(makeCalendar(), timeOff);
  await taking(from, []);
  await taking(from, [PATS]);
  return from;
}

/** Each time off kept: whose, its first day, where it stands and what each line of its history tells. */
async function told({ timeOff }: CalendarSources): Promise<string[]> {
  return (await timeOff.all()).map(({ person, from, state, log }) => {
    return [person, from, state, ...log.map(({ kind }) => kind ?? 'by a person')].join(' ');
  });
}

test('AC2: a waiting request follows its event to its days, and the same reading again changes nothing more', async () => {
  const from = await requested();
  const moved = { ...PATS, first: '2026-12-08', summary: 'Pat, later' };
  await taking(from, [moved]);
  const [once] = await from.timeOff.all();
  await taking(from, [moved]);
  assert.deepEqual([once?.from, once?.note, once?.state], ['2026-12-08', 'Pat, later', 'asked']);
  assert.deepEqual(await told(from), ['pm-1 2026-12-08 asked cameFromCalendar movedInCalendar']);
});

test('AC2: a waiting request is withdrawn with its event, once, and stays so when the event is back', async () => {
  const from = await requested();
  await taking(from, []);
  await taking(from, []);
  await taking(from, [PATS]);
  assert.deepEqual(await told(from), ['pm-1 2026-12-07 withdrawn cameFromCalendar deletedInCalendar']);
});

test('AC2: an event given to somebody else withdraws the one request and begins another', async () => {
  const from = await requested();
  await taking(from, [{ ...PATS, summary: 'Dana away' }]);
  assert.deepEqual(await told(from), [
    'pm-1 2026-12-07 withdrawn cameFromCalendar deletedInCalendar',
    'dev-1 2026-12-07 asked cameFromCalendar',
  ]);
});

test('AC2: an event put on the days another was moved from or deleted on is a request of its own', async () => {
  const [moved, deleted] = [await requested(), await requested()];
  const again = { ...PATS, id: 'again' };
  await taking(moved, [{ ...PATS, first: '2026-12-08' }, again]);
  await taking(deleted, [again]);
  assert.deepEqual(
    [await told(moved), await told(deleted)],
    [
      ['pm-1 2026-12-08 asked cameFromCalendar movedInCalendar', 'pm-1 2026-12-07 asked cameFromCalendar'],
      ['pm-1 2026-12-07 withdrawn cameFromCalendar deletedInCalendar', 'pm-1 2026-12-07 asked cameFromCalendar'],
    ],
  );
});

test('AC2: a request asked for in Vikha does not follow the event of the same days', async () => {
  const from = await requested(new MemoryTimeOff(makeKeptTimeOff({ person: 'pm-1' })));
  await taking(from, [{ ...PATS, first: '2026-12-08' }]);
  await taking(from, []);
  assert.deepEqual(await told(from), ['pm-1 2026-12-07 asked']);
});

test('AC2: a calendar not read, or read before the last reading taken in, moves and withdraws nothing', async () => {
  const from = await requested();
  await taking(from, null);
  await taking(from, [], { when: readAt('2026-12-03T14:04') });
  assert.deepEqual(await told(from), ['pm-1 2026-12-07 asked cameFromCalendar']);
});

test('a reading older than the last one taken in brings nothing in, and the last stays the last', async () => {
  const from = await requested();
  const newer = readAt('2026-12-03T14:07');
  await taking(from, [], { when: newer });
  const since = makeTimeOff({ id: 'danas', summary: 'Dana away', first: '2026-12-10', last: '2026-12-11' });
  await taking(from, [PATS, since], { when: readAt('2026-12-03T14:06') });
  const last = await from.taken.taken('team-calendar');
  assert.deepEqual(await told(from), ['pm-1 2026-12-07 withdrawn cameFromCalendar deletedInCalendar']);
  assert.equal(last?.at, newer.at);
});

test('of two readings in one minute the older brings nothing in', async () => {
  const from = await requested();
  const { at, moment } = readAt();
  await taking(from, [{ ...PATS, first: '2026-12-08' }], { when: { at, moment: moment + 40 } });
  await taking(from, [PATS], { when: { at, moment: moment + 10 } });
  assert.deepEqual(await told(from), ['pm-1 2026-12-08 asked cameFromCalendar movedInCalendar']);
});

test('a reading made later is taken in, though the team’s clock shows an earlier minute once its zone was changed', async () => {
  const from = makeCalendarSources(makeCalendar());
  const [inKyiv, inNewYork] = [readAt('2026-12-03T18:00'), readAt('2026-12-03T11:05', 1_796_321_100)];
  await taking(from, [], { when: inKyiv });
  await taking(from, [LATER], { when: inNewYork });
  const last = await from.taken.taken('team-calendar');
  assert.deepEqual([await standing(from), last?.at], [['Pat away: asked'], '2026-12-03T11:05']);
});

test('AC2: a request follows its event also when the minute of the last reading was not kept', async () => {
  const timeOff = new MemoryTimeOff(makeKeptTimeOff({ id: 'waits', source: 'calendar' }));
  const taken = new MemoryTakenEvents(timeOff);
  taken.read.set('team-calendar', {
    at: null,
    moment: null,
    events: [{ event: 'gone', person: 'dev-1', off: 'waits' }],
  });
  const from = { ...makeCalendarSources(makeCalendar(), timeOff), taken };
  await taking(from, []);
  assert.deepEqual(await told(from), ['dev-1 2026-12-07 withdrawn deletedInCalendar']);
});

test('AC2: a request somebody decides on while the calendar is read stays as they made it', async () => {
  const from = await requested();
  const { timeOff } = from;
  const step = { ...makeTimeOffChange('timeOff.decline', { by: 'pm-1' }), at: '2026-12-03T14:05' };
  const move: MemoryTimeOff['move'] = async (opened, became) => {
    await timeOff.move(opened, (held) => ({ off: { ...held, state: 'declined', reason: 'We ship' }, step }));
    return timeOff.move(opened, became);
  };
  await taking({ ...from, timeOff: { all: () => timeOff.all(), move } }, []);
  assert.deepEqual(await told(from), ['pm-1 2026-12-07 declined cameFromCalendar by a person']);
});

test('AC2: a request that could not be kept for another reason fails the reading', async () => {
  const from = await requested();
  const move = (): Promise<never> => Promise.reject(new Error('the database is away'));
  const broken = { ...from, timeOff: { all: () => from.timeOff.all(), move } };
  await assert.rejects(taking(broken, []), /the database is away/u);
});
