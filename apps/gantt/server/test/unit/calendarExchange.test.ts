// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The exchange with the team's calendar (#427): what is written into it, a change it refuses, a calendar that stops
 * answering half-way or does not answer at all, one that is only read, and what is never written.
 *
 * @remarks
 * The calendar was read before with nothing in it, unless said; now is `CLOCK`, 3 Dec 2026. Dana's leave is of 7 to 9
 * Dec, and Pat's of the same days.
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff, TimeOffAction } from '@vikha/domain';
import { test } from 'vitest';
import { CalendarExchange } from '../../src/application/calendarExchange.ts';
import type { ErrorReporter, TimeOffCalendar } from '../../src/application/ports.ts';
import { PlanService } from '../../src/application/refresh.ts';
import type { EventChange } from '../../src/domain/shownTimeOff.ts';
import { makeCalendar, makeCalendarSources, makeReading, MemoryCalendar, readAt } from '../calendars.ts';
import { makeLogEntry, makeTimeOff } from '../factories.ts';
import { makePlanSources } from '../moneyServices.ts';
import { KeptReports } from '../serving.ts';
import { CLOCK, MemoryPayments } from '../support.ts';
import { makeKeptTimeOff, MemoryTimeOff } from '../timeOff.ts';

/** The minute it is now. */
const NOW = CLOCK.minute();

/** Dana's approved leave, and Pat's. */
function bothAway(): KeptTimeOff[] {
  const dana = makeKeptTimeOff({ id: 'danas', state: 'approved' });
  return [dana, { ...dana, id: 'pats', person: 'pm-1' }];
}

/** Dana's leave and Pat's, Dana's approved a minute after the calendar last answered. */
function approvedSince(): KeptTimeOff[] {
  const [dana, ...others] = bothAway();
  const later = makeKeptTimeOff({ ...dana, log: [makeLogEntry('timeOff.approve', { at: '2026-12-02T18:01' })] });
  return [later, ...others];
}

/** An exchange with the calendar over this time off; `isRead`: the calendar was read before. */
async function exchanging(
  calendar: TimeOffCalendar,
  {
    kept = bothAway(),
    isRead = true,
    reporter,
  }: { kept?: KeptTimeOff[]; isRead?: boolean; reporter?: ErrorReporter } = {},
): Promise<CalendarExchange> {
  const from = makeCalendarSources(calendar, new MemoryTimeOff(...kept));
  if (isRead) await from.taken.take(calendar.key, [], readAt('2026-12-02T18:00'));
  return new CalendarExchange(reporter === undefined ? from : { ...from, reporter }, CLOCK);
}

/** What the calendar shows now, by its titles. */
async function shownIn(calendar: TimeOffCalendar): Promise<string[]> {
  return (await calendar.events()).map(({ summary }) => summary);
}

test('AC1: approved time off is in the calendar once written, and writing again changes nothing', async () => {
  const calendar = new MemoryCalendar();
  const exchange = await exchanging(calendar);
  await exchange.write(makeReading().people);
  assert.deepEqual(await shownIn(calendar), ['Dana — away', 'Pat — away']);
  await exchange.write(makeReading().people);
  assert.equal(calendar.asked.length, 2);
  assert.deepEqual(await exchange.state(), { syncedAt: NOW, why: null, unwritten: 0 });
});

test('AC1: two writings at once go one after the other, so nothing is written twice', async () => {
  const calendar = new MemoryCalendar();
  const exchange = await exchanging(calendar);
  const { people } = makeReading();
  await Promise.all([exchange.write(people), exchange.write(people)]);
  assert.equal(calendar.asked.length, 2);
});

test('AC5: a change the calendar refuses is passed over, and what it lacks is counted', async () => {
  const calendar = new MemoryCalendar();
  calendar.onChange = 'refuses';
  const exchange = await exchanging(calendar);
  await exchange.write(makeReading().people);
  assert.deepEqual([calendar.asked.length, await exchange.state()], [2, { syncedAt: NOW, why: null, unwritten: 2 }]);
  await exchange.read();
  assert.equal((await exchange.state())?.unwritten, 2);
});

test('AC5: a calendar that stops answering half-way is asked no further, told, and written the next time', async () => {
  const [calendar, reporter] = [new MemoryCalendar(), new KeptReports()];
  const exchange = await exchanging(calendar, { reporter });
  calendar.onChange = 'silent';
  await exchange.write(makeReading().people);
  assert.deepEqual([calendar.asked.length, await exchange.state()], [1, { syncedAt: NOW, why: 'down', unwritten: 2 }]);
  const told = reporter.reports.map(([error, { action }]) => [String(error), action]);
  assert.deepEqual(told, [['Error: it stopped answering', "write into the team's calendar"]]);
  calendar.onChange = 'makes';
  await exchange.write(makeReading().people);
  assert.deepEqual([(await shownIn(calendar)).length, (await exchange.state())?.unwritten], [2, 0]);
});

test('AC5: what was written before the calendar stopped answering is not counted as lacking', async () => {
  const calendar = new MemoryCalendar();
  const change = (asked: EventChange): Promise<boolean> => {
    if (calendar.asked.length === 1) calendar.onChange = 'silent';
    return calendar.change(asked);
  };
  const { key } = calendar;
  const stopping = { key, events: () => calendar.events(), change };
  const exchange = await exchanging(stopping, { reporter: new KeptReports() });
  await exchange.write(makeReading().people);
  assert.deepEqual(await exchange.state(), { syncedAt: NOW, why: 'down', unwritten: 1 });
});

test('AC5: a calendar that cannot be read is not written; what changed since it last answered is counted', async () => {
  const calendar = new MemoryCalendar();
  calendar.isDown = true;
  const exchange = await exchanging(calendar, { kept: approvedSince() });
  await exchange.write(makeReading().people);
  assert.deepEqual(
    [calendar.asked, await exchange.state()],
    [[], { syncedAt: '2026-12-02T18:00', why: 'down', unwritten: 1 }],
  );
});

test('AC5: a calendar that never answered lacks everything approved, and the last answer is remembered after it', async () => {
  const calendar = new MemoryCalendar();
  const exchange = await exchanging(calendar, { isRead: false });
  calendar.isDown = true;
  assert.deepEqual(await exchange.state(), { syncedAt: null, why: 'down', unwritten: 2 });
  calendar.isDown = false;
  await exchange.read();
  calendar.isDown = true;
  await exchange.read();
  assert.deepEqual(await exchange.state(), { syncedAt: NOW, why: 'down', unwritten: 0 });
});

test('AC4: a calendar nothing was taken in from yet is not written', async () => {
  const calendar = new MemoryCalendar(makeTimeOff());
  const exchange = await exchanging(calendar, { isRead: false });
  await exchange.write(makeReading().people);
  assert.deepEqual(calendar.asked, []);
});

test('a calendar Vikha only ever reads is not read again to be written, and lacks nothing', async () => {
  let reads = 0;
  const calendar = { ...makeCalendar(), events: () => ((reads += 1), Promise.reject(new Error('down'))) };
  const exchange = await exchanging(calendar, { kept: approvedSince() });
  await exchange.write(makeReading().people);
  assert.equal(reads, 0);
  assert.deepEqual(await exchange.state(), { syncedAt: '2026-12-02T18:00', why: 'down', unwritten: 0 });
});

test('the time off of the example a workspace starts from is never written, whatever was made of it since', async () => {
  const calendar = new MemoryCalendar();
  const line = makeLogEntry<TimeOffAction>('timeOff.ask');
  const [dana, pats] = bothAway();
  const ofExample = {
    ...dana,
    log: [
      { ...line, comment: 'Set up with the demo' },
      { ...line, comment: 'moved' },
    ],
  };
  const own = { ...pats, log: [{ ...line, comment: 'Set up with the demo team' }] };
  const exchange = await exchanging(calendar, { kept: [makeKeptTimeOff(ofExample), makeKeptTimeOff(own)] });
  await exchange.write(makeReading().people);
  assert.deepEqual(await shownIn(calendar), ['Pat — away']);
});

test('a failure of Vikha’s own while writing is told, and stops nobody', async () => {
  const reporter = new KeptReports();
  const from = makeCalendarSources(new MemoryCalendar());
  const timeOff = new MemoryTimeOff();
  timeOff.all = () => Promise.reject(new Error('the database is away'));
  await from.taken.take('team-calendar', [], readAt(NOW));
  await new CalendarExchange({ ...from, timeOff, reporter }, CLOCK).write([]);
  assert.deepEqual(
    reporter.reports.map(([error]) => String(error)),
    ['Error: the database is away'],
  );
});

test('AC1 AC3: the calendar follows the plan built again and time off kept since, under the names colleagues see', async () => {
  const calendar = new MemoryCalendar();
  const timeOff = new MemoryTimeOff(...bothAway());
  const plans = new PlanService({
    ...makePlanSources(new MemoryPayments()),
    timeOff,
    calendar: makeCalendarSources(calendar, timeOff),
  });
  const { plan } = await plans.last();
  await plans.timeOffKept();
  const named = new Map(plan.people.map(({ id, name }) => [id, name]));
  const both = ['dev-1', 'pm-1'].map((id) => `${named.get(id) ?? ''} — away`);
  assert.deepEqual(await shownIn(calendar), both);
  calendar.holds = [];
  timeOff.kept.delete('pats');
  await plans.refresh();
  await plans.timeOffKept();
  assert.deepEqual(await shownIn(calendar), both.slice(0, 1));
});

test('AC2: a request that follows its event writes nothing into the calendar, moved or given to nobody known', async () => {
  const theirs = makeTimeOff({ id: 'theirs', first: '2026-12-07', last: '2026-12-09' });
  const [calendar, timeOff] = [new MemoryCalendar(), new MemoryTimeOff()];
  const from = makeCalendarSources(calendar, timeOff);
  await from.taken.take(calendar.key, [], readAt('2026-12-02T18:00'));
  const plans = new PlanService({ ...makePlanSources(new MemoryPayments()), timeOff, calendar: from });
  const states: string[] = [];
  const last = { ...theirs, last: '2026-12-10' };
  for (const holds of [theirs, last, { ...last, summary: 'Office party' }]) {
    calendar.holds = [holds];
    await plans.refresh();
    await plans.timeOffKept();
    states.push(...(await timeOff.all()).map(({ to, state }) => `${to} ${state}`));
  }
  assert.deepEqual(states, ['2026-12-09 asked', '2026-12-10 asked', '2026-12-10 withdrawn']);
  assert.deepEqual(calendar.asked, []);
});

test('a plan with no calendar follows nothing', async () => {
  const plans = new PlanService(makePlanSources(new MemoryPayments()));
  await plans.timeOffKept();
  assert.equal(await plans.calendarState(), null);
});
