// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the invented studio's people ask for when the demo is made (#423): each asks for their own through the use case,
 * the PM decides on some of it, and all of it goes with the example.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { DemoRequest } from '../../src/application/ports.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { timeOffUntil } from '../../src/infrastructure/demo/people.ts';
import { makeNewcomer, openExample } from '../copying.ts';
import { makeKeptTimeOff, makeSentTimeOff } from '../timeOff.ts';

/** The days between two, in days. */
function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** The demo's request for Dana's leave, decided on so. */
function makeRequest(decided: DemoRequest['decided']): DemoRequest {
  return { off: makeSentTimeOff({ reason: 'We ship' }), decided };
}

test('each person asks for their own, and the PM approves one, declines one and leaves one waiting', async () => {
  const asked = [makeRequest(null), makeRequest('approved'), makeRequest('declined')];
  const { timeOff } = await openExample({ asked });
  const kept = await timeOff.all();
  const steps = kept.map(({ log }) => log.map((line) => `${line.by} ${line.action}`));
  assert.deepEqual(
    kept.map(({ state, reason, by }) => [state, reason, by]),
    [
      ['asked', '', null],
      ['approved', '', 'pm-1'],
      ['declined', 'We ship', 'pm-1'],
    ],
  );
  const ask = 'dev-1 timeOff.ask';
  assert.deepEqual(steps, [[ask], [ask, 'pm-1 timeOff.approve'], [ask, 'pm-1 timeOff.decline']]);
});

test('each step says what it was, and that it came with the demo', async () => {
  const { timeOff } = await openExample({ asked: [makeRequest('approved'), makeRequest('declined')] });
  const said = [...timeOff.kept.values()].map(({ log }) => log.map((line) => line.summary));
  const reasons = [...timeOff.kept.values()].flatMap(({ log }) => log.map((line) => line.comment));
  assert.deepEqual(said, [
    ['Asked for time off', 'Approved the time off'],
    ['Asked for time off', 'Declined the time off'],
  ]);
  assert.deepEqual([...new Set(reasons)], ['Set up with the demo']);
});

test('#386 AC5: the example’s time off goes with it, and what a person asked for stays', async () => {
  const { copy, timeOff } = await openExample({ asked: [{ off: makeSentTimeOff(), decided: null }] });
  timeOff.kept.set('own', makeKeptTimeOff({ id: 'own' }));
  await copy.clearExample(makeNewcomer().email);
  assert.deepEqual([...timeOff.kept.keys()], ['own']);
});

test('the studio asks for a week that waits, three hours approved and a week declined, all still to come', () => {
  const requests = STUDIO.requests('2026-12-18');
  assert.deepEqual(
    requests.map(({ off, decided }) => [off.person, daysBetween(off.from, off.to), off.hours, off.kind, decided]),
    [
      ['acct-omar', 4, null, 'leave', null],
      ['acct-lee', 0, 3, 'sick', 'approved'],
      ['acct-theo', 4, null, 'other', 'declined'],
    ],
  );
  assert.deepEqual(
    requests.map(({ off }) => [off.reason === '', off.from > '2026-12-18', new Date(off.from).getUTCDay()]),
    [
      [true, true, 1],
      [true, true, 3],
      [false, true, 1],
    ],
  );
});

/** What the studio asks for when the demo is made on this day: whose, from, to and the note. */
function askedOn(day: string): string[] {
  return STUDIO.requests(day).map(({ off }) => [off.person, off.from, off.to, off.note].join(' '));
}

test('each asks for the first week they are not away in, saying what it is for', () => {
  assert.deepEqual(askedOn('2026-12-18'), [
    'acct-omar 2027-01-04 2027-01-08 A trip to the sea',
    'acct-lee 2026-12-23 2026-12-23 Dentist',
    'acct-theo 2026-12-28 2027-01-01 A course',
  ]);
});

test('one who is away in the week they would ask for asks for the first one after it', () => {
  assert.deepEqual(
    [askedOn('2027-04-27'), askedOn('2027-02-23')],
    [
      [
        'acct-omar 2027-05-17 2027-05-21 A trip to the sea',
        'acct-lee 2027-05-19 2027-05-19 Dentist',
        'acct-theo 2027-05-10 2027-05-14 A course',
      ],
      [
        'acct-omar 2027-03-15 2027-03-19 A trip to the sea',
        'acct-lee 2027-03-03 2027-03-03 Dentist',
        'acct-theo 2027-03-15 2027-03-19 A course',
      ],
    ],
  );
});

test('whatever day the demo is made on, nobody asks for a week they are away in already', () => {
  const days = Array.from({ length: 52 }, (_, week) => new Date(Date.UTC(2026, 11, 18 + 7 * week)).toISOString());
  const clashes = days.flatMap((day) => {
    const away = timeOffUntil('2028-12-31');
    return STUDIO.requests(day.slice(0, 10)).filter(({ off }) =>
      away.some((one) => one.person === off.person && one.from <= off.to && one.to >= off.from),
    );
  });
  assert.deepEqual(clashes, []);
});
