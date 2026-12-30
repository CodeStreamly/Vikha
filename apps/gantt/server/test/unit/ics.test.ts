// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the time off calendar from its iCal text: which local days each event covers.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { IcsCalendar, timeOffEvents } from '../../src/infrastructure/calendar/ics.ts';
import type { Send } from '../../src/infrastructure/http.ts';
import { answer } from '../http.ts';

/** Five events: two all-day, one cancelled, one timed inside a day, one timed over midnight. */
const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:1',
  'SUMMARY:Vacation — Kim',
  'DTSTART;VALUE=DATE:20261123',
  'DTEND;VALUE=DATE:20261128',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:2',
  'SUMMARY:Sick leave — Lee',
  'DTSTART;VALUE=DATE:20261119',
  'DTEND;VALUE=DATE:20261120',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:3',
  'SUMMARY:Day off — Ray',
  'STATUS:CANCELLED',
  'DTSTART;VALUE=DATE:20261119',
  'DTEND;VALUE=DATE:20261120',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:4',
  'SUMMARY:Dana away',
  'DTSTART:20261120T080000Z',
  'DTEND:20261120T150000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:5',
  'SUMMARY:Trip — Dana',
  'DTSTART:20261121T200000Z',
  'DTEND:20261122T100000Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

/** The text's events in Kyiv, each without what it is known by. */
function readFrom(text: string): object[] {
  const isOther = ([name]: readonly [string, unknown]): boolean => name !== 'id';
  return timeOffEvents(text, 'Europe/Kyiv').map((event) => Object.fromEntries(Object.entries(event).filter(isOther)));
}

/** What the only event of these lines is known by. */
function idOf(...lines: readonly string[]): string {
  const [event] = timeOffEvents(
    ['BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261203', ...lines, 'END:VEVENT'].join('\n'),
    'UTC',
  );
  return event?.id ?? '';
}

test('an event is known by its id, moved and renamed too, and one repeat changed apart is another', () => {
  const own = idOf('UID:1', 'SUMMARY:Dana away');
  assert.match(own, /^[0-9a-f]{64}$/u);
  assert.equal(idOf('UID:1', 'SUMMARY:Dana, later'), own);
  assert.notEqual(idOf('UID:2', 'SUMMARY:Dana away'), own);
  assert.notEqual(idOf('UID:1', 'SUMMARY:Dana away', 'RECURRENCE-ID;VALUE=DATE:20261203'), own);
});

test('an event with no id is known by its start and its title', () => {
  const own = idOf('SUMMARY:Dana away');
  assert.deepEqual([idOf('SUMMARY:Dana away') === own, idOf('SUMMARY:Pat away') === own], [true, false]);
});

test('two events with no id and one title are told apart by their starts', () => {
  const [monday, friday] = ['20261207', '20261211'].map((day) =>
    idOf('SUMMARY:Dana away', `DTSTART;VALUE=DATE:${day}`),
  );
  assert.match(monday ?? '', /^[0-9a-f]{64}$/u);
  assert.notEqual(monday, friday);
});

test('an all-day event ends the day before its end, and a cancelled one is dropped', () => {
  const events = timeOffEvents(ICS, 'Europe/Kyiv');
  assert.deepEqual(events.map((e) => [e.summary, e.first, e.last]).sort(), [
    ['Dana away', '2026-11-20', '2026-11-20'],
    ['Sick leave — Lee', '2026-11-19', '2026-11-19'],
    ['Trip — Dana', '2026-11-21', '2026-11-22'],
    ['Vacation — Kim', '2026-11-23', '2026-11-27'],
  ]);
});

test('a timed event inside one day has its hours and no creator', () => {
  const about = { creator: '', first: '2026-11-20', last: '2026-11-20', hours: 7 };
  assert.deepEqual(readFrom(ICS)[2], { summary: 'Dana away', ...about });
});

test('a timed event over two days covers both as whole days', () => {
  const found = timeOffEvents(ICS, 'Europe/Kyiv').find((e) => e.summary === 'Trip — Dana');
  assert.deepEqual([found?.first, found?.last, found?.hours], ['2026-11-21', '2026-11-22', null]);
});

test('folded lines, escapes, zones and events without an end are read', () => {
  const text = [
    'BEGIN:VEVENT',
    'SUMMARY:Half day\\, Dana',
    '  away',
    'DTSTART;TZID=Europe/Kyiv:20261201T090000',
    'DTEND;TZID=Europe/Kyiv:20261201T130000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Floating',
    'DTSTART:20261202T100000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:One day',
    'DTSTART;VALUE=DATE:20261203',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:No start',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Bad start',
    'DTSTART:soon',
    'END:VEVENT',
  ].join('\n');
  assert.deepEqual(readFrom(text), [
    { summary: 'Half day, Dana away', creator: '', first: '2026-12-01', last: '2026-12-01', hours: 4 },
    { summary: 'Floating', creator: '', first: '2026-12-02', last: '2026-12-02', hours: 0 },
    { summary: 'One day', creator: '', first: '2026-12-03', last: '2026-12-03', hours: null },
  ]);
});

test('the calendar is read from its address, and told from another by a digest of it', async () => {
  const calendar = new IcsCalendar('https://x/a.ics', 'Europe/Kyiv', () => Promise.resolve(answer(ICS)));
  assert.equal((await calendar.events()).length, 4);
  const other = new IcsCalendar('https://x/b.ics', 'Europe/Kyiv');
  assert.match(calendar.key, /^[0-9a-f]{64}$/u);
  assert.notEqual(calendar.key, other.key);
});

test('an address that answers something else than a calendar is not read, and an empty calendar is', async () => {
  const reading = (text: string) =>
    new IcsCalendar('https://x/a.ics', 'Europe/Kyiv', () => Promise.resolve(answer(text))).events();
  await assert.rejects(reading('<html><title>Sign in</title></html>'), { message: 'its address answered no calendar' });
  await assert.rejects(reading(''), { message: 'its address answered no calendar' });
  assert.deepEqual(await reading('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR'), []);
});

test('a calendar that refuses names the server, and one that cannot be asked only says so', async () => {
  const reading = (send: Send) => new IcsCalendar('https://x/private-1/a.ics', 'Europe/Kyiv', send).events();
  await assert.rejects(
    reading(() => Promise.resolve(answer('', 404))),
    { message: 'HTTP 404 for https://x' },
  );
  const timedOut = Object.assign(new Error('https://x/private-1/a.ics'), { name: 'TimeoutError' });
  const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  vi.useFakeTimers();
  const failed = assert.rejects(
    reading(() => Promise.reject(timedOut)),
    { message: 'its address did not answer', cause: timedOut },
  );
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  const lines = said.mock.calls.map(([line]) => line);
  said.mockRestore();
  await failed;
  assert.deepEqual(
    lines,
    [10, 30, 60].map((wait) => `Time off calendar: TimeoutError, trying again in ${String(wait)}s\n`),
  );
});

test('an event without a summary, a parameter without a value, a new line escaped and ends of the other kind', () => {
  const text = [
    'BEGIN:VEVENT',
    'DTSTART;X-FLAG;VALUE=DATE:20261207',
    'DTEND:20261208T120000Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Away\\nall day',
    'DTSTART:20261209T080000Z',
    'DTEND;VALUE=DATE:20261210',
    'END:VEVENT',
  ].join('\r\n');
  assert.deepEqual(readFrom(text), [
    { summary: '', creator: '', first: '2026-12-07', last: '2026-12-07', hours: null },
    { summary: 'Away\nall day', creator: '', first: '2026-12-09', last: '2026-12-09', hours: 0 },
  ]);
});

test('a moment in another zone is on the day it is for the team, whatever else its line says', () => {
  const zone = 'X-LOCAL;TZID=America/New_York';
  const lines = ['BEGIN:VEVENT', `DTSTART;${zone}:20261201T200000`, `DTEND;${zone}:20261201T220000`, 'END:VEVENT'];
  assert.deepEqual(readFrom(lines.join('\n')), [
    { summary: '', creator: '', first: '2026-12-02', last: '2026-12-02', hours: 2 },
  ]);
});

test('a moment in UTC is on the day it is for the team', () => {
  const lines = ['BEGIN:VEVENT', 'DTSTART:20261209T230000Z', 'DTEND:20261210T010000Z', 'END:VEVENT'];
  assert.deepEqual(readFrom(lines.join('\n')), [
    { summary: '', creator: '', first: '2026-12-10', last: '2026-12-10', hours: 2 },
  ]);
});
