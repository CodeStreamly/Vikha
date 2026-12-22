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
  const found = timeOffEvents(ICS, 'Europe/Kyiv').find((e) => e.summary === 'Dana away');
  assert.deepEqual(found, { summary: 'Dana away', creator: '', first: '2026-11-20', last: '2026-11-20', hours: 7 });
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
  assert.deepEqual(timeOffEvents(text, 'Europe/Kyiv'), [
    { summary: 'Half day, Dana away', creator: '', first: '2026-12-01', last: '2026-12-01', hours: 4 },
    { summary: 'Floating', creator: '', first: '2026-12-02', last: '2026-12-02', hours: 0 },
    { summary: 'One day', creator: '', first: '2026-12-03', last: '2026-12-03', hours: null },
  ]);
});

test('the calendar is read from its address', async () => {
  const calendar = new IcsCalendar('https://x/a.ics', 'Europe/Kyiv', () => Promise.resolve(answer(ICS)));
  assert.equal((await calendar.events()).length, 4);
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
  assert.deepEqual(timeOffEvents(text, 'Europe/Kyiv'), [
    { summary: '', creator: '', first: '2026-12-07', last: '2026-12-07', hours: null },
    { summary: 'Away\nall day', creator: '', first: '2026-12-09', last: '2026-12-09', hours: 0 },
  ]);
});
