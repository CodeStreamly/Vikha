// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What becomes of a waiting request when its event in the team's calendar is moved, deleted or given to somebody else
 * (#427), and which time off no event changes.
 *
 * @remarks
 * Dana (`dev-1`, also Danka) works 40 hours a week, Pat (`pm-1`) 20; now is 14:05 on 3 Dec 2026 (`test/calendars.ts`).
 * The request is Dana's of 7 to 9 Dec, taken in from the event `event-1`.
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff } from '@vikha/domain';
import { test } from 'vitest';
import { requestsMoved, type MovedRequest } from '../../src/domain/movedEvents.ts';
import type { LinkedEvent, Reading } from '../../src/domain/takingIn.ts';
import type { TimeOff } from '../../src/domain/timeOff.ts';
import { makeReading } from '../calendars.ts';
import { makeEmail, makeLogEntry, makeTimeOff } from '../factories.ts';
import { makeKeptTimeOff } from '../timeOff.ts';

/** Dana's request of 7 to 9 Dec 2026 as it came from the calendar. */
function makeRequest(over: Partial<KeptTimeOff> = {}): KeptTimeOff {
  const log = [makeLogEntry('timeOff.ask', { summary: 'Came from the team calendar' })];
  return makeKeptTimeOff({ id: 'request', kind: 'other', note: 'Danka away', source: 'calendar', log, ...over });
}

/** The request without its id and its history, as a change leaves it. */
function makeOff(over: Partial<MovedRequest['became']['off']>): MovedRequest['became']['off'] {
  const about = { person: 'dev-1', from: '2026-12-07', to: '2026-12-09', hours: null, note: 'Danka away' };
  const stands = { state: 'asked', reason: '', asked: '2026-12-03', by: null, source: 'calendar' } as const;
  return { ...about, kind: 'other', ...stands, ...over };
}

/** The event of the request, as the calendar holds it now. */
function makeEvent(over: Partial<TimeOff> = {}): TimeOff {
  return makeTimeOff({ first: '2026-12-07', last: '2026-12-09', summary: 'Danka away', ...over });
}

/** That this event was taken in for Dana as the request. */
function linked(event = 'event-1'): LinkedEvent {
  return { event, person: 'dev-1', off: 'request' };
}

/** What the calendar's reading of these events changes of the request, all of it said by `over`. */
function moving(
  events: readonly TimeOff[],
  { request = makeRequest(), links = [linked()], ...over }: Partial<Reading> & Partial<Asked> = {},
): MovedRequest[] {
  return requestsMoved(events, links, makeReading({ kept: [request], ...over }));
}

/** The request read with, and what was taken in from the calendar. */
interface Asked {
  readonly request: KeptTimeOff;
  readonly links: readonly LinkedEvent[];
}

/** The days, the hours and where the only request changed stands; null when none is changed. */
function became(changed: readonly MovedRequest[]): unknown[] | null {
  assert.ok(changed.length < 2);
  const off = changed[0]?.became.off;
  return off === undefined ? null : [off.from, off.to, off.hours, off.state];
}

test('an event moved to other days moves its request, which goes on waiting, and the step keeps what it was', () => {
  const event = makeEvent({ first: '2026-12-14', last: '2026-12-15', summary: ' Danka, later ' });
  const { from, to, hours, kind, note } = makeRequest();
  assert.deepEqual(moving([event]), [
    {
      ...{ id: 'request', seen: 1 },
      became: {
        off: makeOff({ from: '2026-12-14', to: '2026-12-15', note: 'Danka, later' }),
        step: {
          ...{ at: '2026-12-03T14:05', by: 'dev-1', action: 'timeOff.edit', kind: 'movedInCalendar' },
          ...{ summary: 'Moved in the team calendar', comment: '', before: { from, to, hours, kind, note } },
        },
      },
    },
  ]);
});

test('the first day alone, the last day alone and the hours alone move the request', () => {
  const day = { from: '2026-12-07', to: '2026-12-07' };
  const whole = makeRequest(day);
  const part = makeRequest({ ...day, hours: 2 });
  const event = (over: Partial<TimeOff>): TimeOff => makeEvent({ last: '2026-12-07', ...over });
  assert.deepEqual(
    [
      became(moving([makeEvent({ first: '2026-12-08' })])),
      became(moving([makeEvent({ last: '2026-12-10' })])),
      became(moving([event({ hours: 3 })], { request: part })),
      became(moving([event({ hours: 1.5 })], { request: part })),
      became(moving([event({ hours: 3 })], { request: whole })),
      became(moving([event({})], { request: part })),
    ],
    [
      ['2026-12-08', '2026-12-09', null, 'asked'],
      ['2026-12-07', '2026-12-10', null, 'asked'],
      ['2026-12-07', '2026-12-07', 3, 'asked'],
      ['2026-12-07', '2026-12-07', 1.5, 'asked'],
      ['2026-12-07', '2026-12-07', 3, 'asked'],
      ['2026-12-07', '2026-12-07', null, 'asked'],
    ],
  );
});

test('an event as it was, and one only given another title, change nothing', () => {
  assert.deepEqual([moving([makeEvent()]), moving([makeEvent({ summary: 'Danka by the sea' })])], [[], []]);
  const part = { request: makeRequest({ to: '2026-12-07', hours: 8 }) };
  assert.deepEqual(moving([makeEvent({ last: '2026-12-07', hours: 10 })], part), []);
});

test('the history names whoever put the event there when they are on the chart, else the person away', () => {
  const by = (creator: string): string | undefined =>
    moving([makeEvent({ last: '2026-12-10', creator })])[0]?.became.step.by;
  assert.deepEqual([by(makeEmail('pat')), by(makeEmail('stranger'))], ['pm-1', 'dev-1']);
});

test('an event moved to days Vikha could not keep leaves the request as it was', () => {
  assert.deepEqual([moving([makeEvent({ last: '2032-12-07' })]), moving([makeEvent({ hours: 0 })])], [[], []]);
});

test('an event deleted withdraws its request, in the name of the person away', () => {
  const step = { at: '2026-12-03T14:05', by: 'dev-1', action: 'timeOff.withdraw', kind: 'deletedInCalendar' };
  assert.deepEqual(moving([makeEvent({ id: 'event-2' })]), [
    {
      ...{ id: 'request', seen: 1 },
      became: {
        off: makeOff({ state: 'withdrawn' }),
        step: { ...step, summary: 'Deleted from the team calendar', comment: '' },
      },
    },
  ]);
});

test('an event gone withdraws a request whose last day is today, and leaves one whose days have passed', () => {
  const request = (to: string): Partial<Asked> => ({ request: makeRequest({ from: '2026-12-01', to }) });
  assert.deepEqual(
    [became(moving([], request('2026-12-03'))), moving([], request('2026-12-02'))],
    [['2026-12-01', '2026-12-03', null, 'withdrawn'], []],
  );
});

test('an event that names somebody else now, or nobody, withdraws the request, moved or not', () => {
  const withdrawn = ['2026-12-07', '2026-12-09', null, 'withdrawn'];
  assert.deepEqual(
    [
      became(moving([makeEvent({ summary: 'Pat away' })])),
      became(moving([makeEvent({ summary: 'Office party', first: '2026-12-08' })])),
      moving([makeEvent({ summary: 'Office party', creator: makeEmail() })]),
      moving([makeEvent({ summary: 'Pat and Dana away' })]),
    ],
    [withdrawn, withdrawn, [], []],
  );
});

test('time off decided on or taken back is never changed by the calendar, its event moved or deleted', () => {
  const decided = [
    makeRequest({ state: 'approved', by: 'pm-1' }),
    makeRequest({ state: 'declined', by: 'pm-1', reason: 'We ship' }),
    makeRequest({ state: 'withdrawn' }),
  ];
  const changed = decided.flatMap((request) => [
    ...moving([makeEvent({ last: '2026-12-10' })], { request }),
    ...moving([], { request }),
  ]);
  assert.deepEqual(changed, []);
});

test('time off asked for in Vikha, taken in from no event read, or of a person off the plan follows nothing', () => {
  const events = [makeEvent({ last: '2026-12-10' })];
  const [people, own] = [makeReading().people.slice(1), makeRequest({ source: null })];
  assert.deepEqual(
    [
      moving(events, { request: own }),
      moving([], { request: own }),
      moving(events, { links: [] }),
      moving([], { people }),
    ],
    [[], [], [], []],
  );
});

test('another person’s event moved or deleted leaves this person’s request as it was', () => {
  const links = [linked(), { event: 'pats', person: 'pm-1', off: 'pats' }];
  const pats = makeEvent({ id: 'pats', summary: 'Pat away', first: '2026-12-08' });
  assert.deepEqual([moving([makeEvent(), pats], { links }), moving([makeEvent()], { links })], [[], []]);
});

test('a request of two events stands while one of them says its days, moves with both and goes with the last', () => {
  const links = [linked(), linked('event-2')];
  const [second, later] = [makeEvent({ id: 'event-2' }), makeEvent({ id: 'event-2', last: '2026-12-10' })];
  assert.deepEqual(
    [
      moving([second], { links }),
      moving([makeEvent({ last: '2026-12-11' }), second], { links }),
      became(moving([makeEvent({ last: '2032-12-07' }), later], { links })),
      became(moving([later], { links })),
      became(moving([], { links })),
    ],
    [
      [],
      [],
      ['2026-12-07', '2026-12-10', null, 'asked'],
      ['2026-12-07', '2026-12-10', null, 'asked'],
      ['2026-12-07', '2026-12-09', null, 'withdrawn'],
    ],
  );
});
