// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the team's calendar is made to show (#427): Vikha's own events of approved time off, somebody else's events
 * that say the same, those that no longer do, and what is left as it is.
 *
 * @remarks
 * Dana (`dev-1`) works 40 hours a week and Pat (`pm-1`) 20 (`test/calendars.ts`); today is 3 Dec 2026, and the leave is
 * Dana's of 7 to 9 Dec, approved unless said.
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff, TimeOffAction } from '@vikha/domain';
import { test } from 'vitest';
import { changedSince, changesFor, countOf, type EventChange, type Following } from '../../src/domain/shownTimeOff.ts';
import type { TimeOff } from '../../src/domain/timeOff.ts';
import { makeReading } from '../calendars.ts';
import { makeLogEntry, makeTimeOff } from '../factories.ts';
import { makeKeptTimeOff } from '../timeOff.ts';

/** Dana's approved leave of 7 to 9 Dec 2026. */
function makeLeave(over: Partial<KeptTimeOff> = {}): KeptTimeOff {
  return makeKeptTimeOff({ id: 'leave', state: 'approved', ...over });
}

/** The event Vikha wrote for the leave. */
function makeOwn(over: Partial<TimeOff> = {}): TimeOff {
  const event = makeTimeOff({ id: 'own', summary: 'Dana — away', first: '2026-12-07', last: '2026-12-09' });
  return { ...event, wrote: 'leave', ...over };
}

/** Somebody's event of the same days. */
function makeTheirs(over: Partial<TimeOff> = {}): TimeOff {
  return makeTimeOff({ id: 'theirs', first: '2026-12-07', last: '2026-12-09', ...over });
}

/** That their event was taken in for Dana as this time off. */
function linked(off = 'leave', person = 'dev-1'): Following['links'][number] {
  return { event: 'theirs', person, off };
}

/** What changes for this time off, with these events, on 3 Dec 2026. */
function changing(kept: readonly KeptTimeOff[], over: Partial<Following> = {}): EventChange[] {
  const { people } = makeReading();
  const nothing = { events: [], links: [] };
  return changesFor({ ...nothing, kept, people, today: '2026-12-03', ...over });
}

/** The event written for the leave. */
function written(over: object = {}): EventChange {
  const away = { off: 'leave', title: 'Dana — away', first: '2026-12-07', last: '2026-12-09' };
  return { kind: 'write', away: { ...away, ...over } };
}

/** An event of these time offs removed. */
function removed(event: string, ...offs: readonly string[]): EventChange {
  return { kind: 'remove', event, offs };
}

test('AC1: approved time off is written with the name and the days alone, and nothing else is', () => {
  const others = (['asked', 'declined', 'withdrawn'] as const).map((state) => makeLeave({ id: state, state }));
  const changes = changing([makeLeave({ kind: 'sick', note: 'Dentist' }), ...others]);
  assert.deepEqual(changes, [written()]);
  assert.equal(JSON.stringify(changes).includes('Dentist'), false);
});

test('AC1: a part of a day says for how long', () => {
  const part = makeLeave({ to: '2026-12-07', hours: 3 });
  assert.deepEqual(changing([part]), [written({ title: 'Dana — away, 3 h', last: '2026-12-07' })]);
});

test('AC1: an event of Vikha’s follows its time off: rewritten with its days, gone once it is taken back', () => {
  const events = [makeOwn()];
  assert.deepEqual(changing([makeLeave()], { events }), []);
  assert.deepEqual(changing([makeLeave({ to: '2026-12-10' })], { events }), [written({ last: '2026-12-10' })]);
  assert.deepEqual(changing([makeLeave({ from: '2026-12-08' })], { events }), [written({ first: '2026-12-08' })]);
  assert.deepEqual(changing([makeLeave({ state: 'withdrawn' })], { events }), [removed('own', 'leave')]);
});

test('AC3: an event of Vikha’s that was moved, renamed, given hours, repeated or deleted is written again', () => {
  const touched = [
    [makeOwn({ first: '2026-12-08' })],
    [makeOwn({ last: '2026-12-08' })],
    [makeOwn({ summary: 'Dana is back' })],
    [makeOwn({ hours: 3 })],
    [makeOwn(), makeOwn({ id: 'own_20261214' })],
    [],
  ];
  assert.deepEqual(
    touched.map((events) => changing([makeLeave()], { events })),
    touched.map(() => [written()]),
  );
});

test('AC2: an event somebody else put there shows the time off taken in from it, while it says the same', () => {
  const found = { events: [makeTheirs()], links: [linked()] };
  assert.deepEqual(changing([makeLeave()], found), []);
  const both = { ...found, events: [makeTheirs(), makeOwn()] };
  assert.deepEqual(changing([makeLeave()], both), [removed('own', 'leave')]);
});

test('AC3: somebody else’s event that no longer says the truth gives way to Vikha’s, and goes with what was taken back', () => {
  const links = [linked()];
  const moved = [makeTheirs({ first: '2026-12-08' }), makeTheirs({ last: '2026-12-08' }), makeTheirs({ hours: 3 })];
  assert.deepEqual(
    moved.map((event) => changing([makeLeave()], { events: [event], links })),
    moved.map(() => [written(), removed('theirs', 'leave')]),
  );
  const back = changing([makeLeave({ state: 'withdrawn' })], { events: [makeTheirs()], links });
  assert.deepEqual(back, [removed('theirs', 'leave')]);
});

test('AC2: somebody else’s event stays while anybody in it waits for a decision or was declined', () => {
  const links = [linked(), linked('pats', 'pm-1')];
  const events = [makeTheirs()];
  const pats = makeLeave({ id: 'pats', person: 'pm-1' });
  const longer = makeLeave({ to: '2026-12-10' });
  assert.deepEqual(
    (['asked', 'declined'] as const).map((state) => changing([longer, { ...pats, state }], { events, links })),
    [[written({ last: '2026-12-10' })], [written({ last: '2026-12-10' })]],
  );
  assert.deepEqual(changing([longer, pats], { events, links }), [
    written({ last: '2026-12-10' }),
    written({ off: 'pats', title: 'Pat — away' }),
    removed('theirs', 'leave', 'pats'),
  ]);
});

test('AC2: an event whose request the calendar itself took back is left, and shows whoever else is away in it', () => {
  const step = makeLogEntry<TimeOffAction>('timeOff.withdraw');
  const gone = makeLeave({ state: 'withdrawn', log: [{ ...step, kind: 'deletedInCalendar' }] });
  const pats = makeLeave({ id: 'pats', person: 'pm-1' });
  const found = { events: [makeTheirs()], links: [linked(), linked('pats', 'pm-1')] };
  assert.deepEqual([changing([gone], found), changing([gone, pats], found)], [[], []]);
  const back = makeLeave({ state: 'withdrawn', log: [step] });
  assert.deepEqual(changing([back], found), [removed('theirs', 'leave')]);
});

test('AC2: an event nothing was taken in from, or whose time off is no longer kept, is left alone', () => {
  const events = [makeTheirs(), makeOwn({ wrote: 'elsewhere' })];
  assert.deepEqual([changing([], { events }), changing([], { events, links: [linked()] })], [[], []]);
});

test('AC1: what ended over a month ago is left as the calendar has it, and so is one off the chart', () => {
  const [last, before] = [
    makeLeave({ from: '2026-11-02', to: '2026-11-02' }),
    makeLeave({ from: '2026-11-01', to: '2026-11-01' }),
  ];
  assert.deepEqual(changing([last]), [written({ first: '2026-11-02', last: '2026-11-02' })]);
  assert.deepEqual(changing([before]), []);
  assert.deepEqual(changing([makeLeave({ person: 'left' })]), []);
  const found = { events: [makeTheirs({ last: '2026-12-08' })], links: [linked()] };
  assert.deepEqual([changing([before], found), changing([makeLeave({ person: 'left' })], found)], [[], []]);
});

test('AC5: changes are counted by the time off they are of, each once', () => {
  assert.equal(countOf([written(), removed('theirs', 'leave', 'pats'), removed('own', 'third')]), 3);
  assert.equal(countOf([]), 0);
});

/** The leave with this last step of its history. */
function makeStepped(action: TimeOffAction, at: string, over = {}): KeptTimeOff {
  const log = [
    makeLogEntry<TimeOffAction>('timeOff.add', { at: '2026-12-01T09:00' }),
    makeLogEntry<TimeOffAction>(action, { at }),
  ];
  return makeLeave({ log, ...over });
}

test('AC5: while the calendar does not answer, what changed since it last did is counted', () => {
  const [before, after] = ['2026-12-03T14:05', '2026-12-03T14:06'];
  const withdrawn = { state: 'withdrawn' } as const;
  const asked = { ...makeStepped('timeOff.withdraw', after, withdrawn) };
  const never = { ...asked, log: asked.log.slice(1) };
  const approved = {
    ...asked,
    log: [...never.log.map((line) => ({ ...line, action: 'timeOff.approve' as const })), ...never.log],
  };
  const kept = [makeStepped('timeOff.edit', before), makeStepped('timeOff.edit', after), asked, never, approved];
  assert.equal(changedSince(kept, before, '2026-12-03'), 3);
  assert.equal(changedSince([makeLeave({ state: 'asked' }), makeLeave()], before, '2026-12-03'), 0);
});

test('AC5: a calendar that never answered lacks all the approved time off that is not long past', () => {
  const past = makeLeave({ from: '2026-11-01', to: '2026-11-01' });
  const kept = [makeLeave(), past, makeLeave({ state: 'asked' }), makeLeave({ state: 'withdrawn' })];
  assert.equal(changedSince(kept, null, '2026-12-03'), 1);
});
