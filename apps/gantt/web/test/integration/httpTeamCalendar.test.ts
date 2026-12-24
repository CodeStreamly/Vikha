// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the team's calendar over HTTP (#427): where the window goes, what the account offers, and each refusal told
 * with the server's reason.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpTeamCalendar } from '../../src/infrastructure/httpTeamCalendar.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer } from '../fixtures.ts';
import { makeOffered } from '../settingUp.ts';

void test('AC1: it begins with POST and answers the service’s page, only over https', async () => {
  const s = fakeServer(200, { url: 'https://calendar.example/ask' });
  assert.equal(await httpTeamCalendar(s.fetchFn).begin(), 'https://calendar.example/ask');
  assert.deepEqual(s.calls, ['POST /api/workspace/calendar']);
  const answers = [{ url: 'http://calendar.example/ask' }, { url: 7 }, {}];
  const begin = (answer: unknown): Promise<string> => httpTeamCalendar(fakeServer(200, answer).fetchFn).begin();
  assert.deepEqual(await outcomesOf(answers, begin), ['HTTP 200', 'HTTP 200', 'HTTP 200']);
});

void test('AC1: what the account offers is read with GET, each calendar with its right and its time off', async () => {
  const s = fakeServer(200, { ...makeOffered(), key: 'x' });
  assert.deepEqual(await httpTeamCalendar(s.fetchFn).offered(), makeOffered());
  assert.deepEqual(s.calls, ['GET /api/workspace/calendar']);
});

void test('AC1: an offer the page cannot read is refused whole', async () => {
  const offered = makeOffered();
  const [first] = offered.calendars;
  const answers = [
    { ...offered, account: null },
    { ...offered, calendars: 'all' },
    { ...offered, calendars: [{ ...first, right: 'own' }] },
    { ...offered, calendars: [{ ...first, events: '4' }] },
    { ...offered, calendars: [{ ...first, name: null }] },
  ];
  const read = (answer: unknown) => httpTeamCalendar(fakeServer(200, answer).fetchFn).offered();
  assert.deepEqual(await outcomesOf(answers, read), Array<string>(5).fill('HTTP 200'));
});

/** The name and the reason of what a read rejects with when the server answers so. */
async function refusalAt(status: number, body: unknown): Promise<readonly [string, string]> {
  const failure: unknown = await httpTeamCalendar(fakeServer(status, body).fetchFn)
    .offered()
    .then(
      () => null,
      (error: unknown) => error,
    );
  return failure instanceof Error ? [failure.constructor.name, failure.message] : ['none', ''];
}

void test('AC1: nothing given, a copy that connects none and an account that gave nothing are refusals with their reason', async () => {
  assert.deepEqual(
    [
      await refusalAt(404, { error: 'No calendar is being connected; start again' }),
      await refusalAt(409, { error: 'This copy connects no calendar' }),
      await refusalAt(422, { error: 'You cancelled', why: 'cancelled' }),
    ],
    [
      ['RequestRefusedError', 'No calendar is being connected; start again'],
      ['RequestRefusedError', 'This copy connects no calendar'],
      ['RequestRefusedError', 'You cancelled'],
    ],
  );
});

void test('AC1: a person not signed in, and a server that failed, are not told as refusals to connect', async () => {
  assert.deepEqual(
    [
      await refusalAt(401, { error: 'Sign in first' }),
      await refusalAt(500, { error: 'Something went wrong on the server', code: 'r-1' }),
    ],
    [
      ['NoAccessError', 'Sign in first'],
      ['ServerFailureError', 'Something went wrong on the server'],
    ],
  );
});
