// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who the person who entered is in the tracker, over HTTP: the offer read from `GET /api/match`, nothing for a person
 * not entered by name, a match kept with `PUT`, and an answer the page cannot read refused.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpMatch } from '../../src/infrastructure/httpMatch.ts';
import { fakeServer } from '../fixtures.ts';
import { makeMatchOffer } from '../signingIn.ts';

/** What a call came to: its value, or the message it was refused with. */
function outcome<T>(call: Promise<T>): Promise<T | string> {
  return call.catch((error: unknown) => (error instanceof Error ? error.message : 'not an error'));
}

void test('the offer is read, none when the copy pulls no tracker, and none for a person not entered by name', async () => {
  const servers = [
    fakeServer(200, { match: makeMatchOffer() }),
    fakeServer(200, { match: null }),
    fakeServer(401, { error: 'Enter first' }),
    fakeServer(403, { error: 'Signed in another way' }),
  ];
  const read = await Promise.all(servers.map((s) => httpMatch(s.fetchFn).read()));
  assert.deepEqual([read, servers[0]?.calls], [[makeMatchOffer(), null, null, null], ['GET /api/match']]);
});

void test('a match is put and answered with the offer after it', async () => {
  const s = fakeServer(200, { match: makeMatchOffer({ current: 'pm-1', asks: false }) });
  const kept = await httpMatch(s.fetchFn).keep('pm-1');
  assert.deepEqual(
    [kept, s.calls],
    [makeMatchOffer({ current: 'pm-1', asks: false }), ['PUT /api/match {"person":"pm-1"}']],
  );
});

void test('a refused match carries the server reason, and a kept match that offers nothing fails', async () => {
  const outcomes = await Promise.all([
    outcome(httpMatch(fakeServer(422, { error: "dev-9 is not among the tracker's people" }).fetchFn).keep('dev-9')),
    outcome(httpMatch(fakeServer(200, { match: null }).fetchFn).keep(null)),
  ]);
  assert.deepEqual(outcomes, [
    "dev-9 is not among the tracker's people",
    'The server kept the match but offers nothing',
  ]);
});

void test('an offer the page cannot read is refused whole', async () => {
  const broken = [
    { ...makeMatchOffer(), tracker: 7 },
    { ...makeMatchOffer(), people: [{ id: 'dev-1' }] },
    { ...makeMatchOffer(), current: 3 },
    { ...makeMatchOffer(), asks: 'yes' },
  ];
  const outcomes = await Promise.all(
    broken.map((match) => outcome(httpMatch(fakeServer(200, { match }).fetchFn).read())),
  );
  assert.deepEqual(outcomes, ['HTTP 200', 'HTTP 200', 'HTTP 200', 'HTTP 200']);
});
