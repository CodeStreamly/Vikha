// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the calendar's events become (#427): approved when they were there first, a request when they come later, once
 * for each person an event is of, with its days, its hours and its title.
 *
 * @remarks
 * Dana (`dev-1`, also Danka) works 40 hours a week, Pat (`pm-1`) 20; now is 14:05 on 3 Dec 2026 (`test/calendars.ts`).
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff } from '@vikha/domain';
import { test } from 'vitest';
import type { MovedTimeOff } from '../../src/domain/keepingTimeOff.ts';
import { takenIn, type Reading, type TakenIn } from '../../src/domain/takingIn.ts';
import type { TimeOff } from '../../src/domain/timeOff.ts';
import { makeReading } from '../calendars.ts';
import { makeEmail, makeTimeOff } from '../factories.ts';
import { makeKeptTimeOff } from '../timeOff.ts';

/** The time off that begins with the event taken in. */
function begunOf({ off }: TakenIn): MovedTimeOff {
  if (typeof off === 'string') throw new Error(`taken as the time off ${off}`);
  return off;
}

/** What begins with these events under this reading. */
function begunWith(events: readonly TimeOff[], over: Partial<Reading> = {}): MovedTimeOff[] {
  return takenIn(events, makeReading(over)).map(begunOf);
}

/** Whose the event is taken in for. */
function ownersOf(over: Partial<TimeOff>): string[] {
  return begunWith([makeTimeOff(over)]).map(({ off }) => off.person);
}

/** Dana's day of 2 Dec 2026 kept in Vikha already. */
function makeKeptDay(over: Partial<KeptTimeOff> = {}): KeptTimeOff {
  return makeKeptTimeOff({ from: '2026-12-02', to: '2026-12-02', ...over });
}

/** What the event of Dana's day of 2 Dec 2026 is taken in as, beside this time off: its id, or `new`. */
function beside(...kept: readonly KeptTimeOff[]): string[] {
  return takenIn([makeTimeOff()], makeReading({ kept })).map(({ off }) => (typeof off === 'string' ? off : 'new'));
}

test('AC2: an event that comes later is a request marked as from the calendar, its title the note', () => {
  const [found] = begunWith([makeTimeOff({ summary: ' Vacation — Danka ', last: '2026-12-04' })]);
  assert.deepEqual(found, {
    off: {
      ...{ person: 'dev-1', from: '2026-12-02', to: '2026-12-04', hours: null, kind: 'other' },
      ...{ note: 'Vacation — Danka', state: 'asked', reason: '', asked: '2026-12-03', by: null, source: 'calendar' },
    },
    step: {
      ...{ at: '2026-12-03T14:05', by: 'dev-1', action: 'timeOff.ask' },
      ...{ summary: 'Came from the team calendar', comment: '', kind: 'cameFromCalendar' },
    },
  });
});

test('AC4: what a calendar held when it was first read is approved, with nobody who approved it', () => {
  const [found] = begunWith([makeTimeOff()], { before: null });
  assert.deepEqual([found?.off.state, found?.off.by, found?.off.source], ['approved', null, 'calendar']);
  const { action, summary, kind } = found?.step ?? {};
  assert.deepEqual([action, summary, kind], ['timeOff.add', 'Was in the team calendar already', 'wasInCalendar']);
});

test('AC1: an event Vikha wrote is taken in by no workspace, at the first reading and later', () => {
  const own = makeTimeOff({ summary: 'Danka — away', wrote: 'some-time-off' });
  assert.deepEqual([begunWith([own]), begunWith([own], { before: null })], [[], []]);
});

test('AC2: an event taken in for a person is not taken in again, moved or renamed since too', () => {
  const before = [{ event: 'event-1', person: 'dev-1' }];
  const moved = makeTimeOff({ first: '2026-12-01', summary: 'Danka and Pat' });
  assert.deepEqual(
    [begunWith([makeTimeOff()], { before }), begunWith([moved], { before }).map(({ off }) => off.person)],
    [[], ['pm-1']],
  );
});

test('AC2: an event is of everyone its title names, by any of their names, whoever put it there', () => {
  assert.deepEqual(ownersOf({ summary: 'Off: Pat, Dana', creator: makeEmail() }), ['dev-1', 'pm-1']);
  assert.deepEqual(ownersOf({ summary: 'Pat off', creator: makeEmail() }), ['pm-1']);
});

test('AC2: an event that names nobody is of whoever put it there, and one of nobody known is left alone', () => {
  assert.deepEqual(ownersOf({ summary: 'Dentist', creator: makeEmail() }), ['dev-1']);
  assert.deepEqual(ownersOf({ summary: 'Dentist', creator: makeEmail('stranger') }), []);
  assert.deepEqual(ownersOf({ summary: 'Office party' }), []);
});

test('AC2: a person the tasks name is known by their name, and a creator off the chart owns nothing', () => {
  const people = [{ id: 'ext-1', name: 'Ann Lee', short: 'AL', norm: 40 }];
  const events = [makeTimeOff({ summary: 'Ann Lee away' }), makeTimeOff({ summary: 'Off', creator: makeEmail() })];
  assert.deepEqual(
    begunWith(events, { people }).map(({ off }) => off.person),
    ['ext-1'],
  );
});

test('AC2: the history names whoever put the event there, when they are on the chart', () => {
  const by = (creator: string): string | undefined => begunWith([makeTimeOff({ creator })])[0]?.step.by;
  assert.deepEqual([by(makeEmail('pat')), by(makeEmail('stranger'))], ['pm-1', 'dev-1']);
});

test('part of a day takes at most the person’s working day, to a hundredth', () => {
  const hours = (summary: string, hours: number): unknown => begunWith([makeTimeOff({ summary, hours })])[0]?.off.hours;
  assert.deepEqual([hours('Pat', 7), hours('Pat', 1.234), hours('Dana', 8)], [4, 1.23, 8]);
});

test('more hours than part of a day may take are the whole day', () => {
  const people = [{ id: 'dev-1', name: 'Dana', short: 'D', norm: 50 }];
  assert.equal(begunWith([makeTimeOff({ hours: 9 })], { people })[0]?.off.hours, null);
});

test('an event Vikha could not keep is left alone: of no time, or longer than five years', () => {
  assert.deepEqual(begunWith([makeTimeOff({ hours: 0 }), makeTimeOff({ last: '2032-12-02' })]), []);
});

test('a title longer than a note may be is cut to it', () => {
  const [found] = begunWith([makeTimeOff({ summary: `Dana ${'a'.repeat(2000)}` })]);
  assert.equal(found?.off.note.length, 2000);
});

test('AC4: the same days of the same person that wait or are approved already are that time off, not a second one', () => {
  assert.deepEqual(beside(makeKeptDay({ id: 'waits' })), ['waits']);
  assert.deepEqual(beside(makeKeptDay({ id: 'taken', state: 'approved', by: 'pm-1' })), ['taken']);
});

test('other days, another person, other hours, a declined one and one taken back are not that time off', () => {
  const others = [
    makeKeptDay({ person: 'pm-1' }),
    makeKeptDay({ from: '2026-12-01' }),
    makeKeptDay({ to: '2026-12-03' }),
    makeKeptDay({ hours: 2 }),
    makeKeptDay({ state: 'declined', reason: 'We ship', by: 'pm-1' }),
    makeKeptDay({ state: 'withdrawn' }),
  ];
  assert.deepEqual(beside(...others), ['new']);
});
