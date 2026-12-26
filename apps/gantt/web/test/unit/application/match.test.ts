// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who the person who entered is in the tracker, as the page uses it: read or nothing once a failure is reported,
 * asked only while the person was never asked, and skipping kept as nobody before the page goes on.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepingMatch, mustMatch, readMatch, skipMatch, type MatchSource } from '../../../src/application/match.ts';
import { reporter } from '../../fixtures.ts';
import { makeMatchOffer, makePress, makeTakenBack } from '../../signingIn.ts';

/** A server whose read gives this offer, or fails when `fails`; every match kept written to `kept`. */
function makeSource(kept: (string | null)[], fails = false): MatchSource {
  return {
    read: () => (fails ? Promise.reject(new Error('HTTP 500')) : Promise.resolve(makeMatchOffer())),
    keep: (person) => {
      kept.push(person);
      return fails ? Promise.reject(new Error('HTTP 500')) : Promise.resolve(makeMatchOffer({ asks: false }));
    },
  };
}

void test('the offer is read, and a failed read is reported and offers nothing', async () => {
  const heard = reporter();
  const offers = [await readMatch(makeSource([]), heard), await readMatch(makeSource([], true), heard)];
  assert.deepEqual(
    [offers, heard.reports],
    [[makeMatchOffer(), null], [['HTTP 500', { action: 'read who you are in the tracker' }]]],
  );
});

void test('the page asks only while there is an offer whose person was never asked', () => {
  assert.deepEqual(
    [mustMatch(makeMatchOffer()), mustMatch(makeMatchOffer({ asks: false })), mustMatch(null)],
    [true, false, false],
  );
});

void test('skipping keeps nobody and goes on, and goes on after a failure too, reported', async () => {
  const [kept, went, heard] = [[] as (string | null)[], [] as string[], reporter()];
  await skipMatch(makeSource(kept), heard, () => went.push('on'));
  await skipMatch(makeSource(kept, true), heard, () => went.push('on after failure'));
  assert.deepEqual(
    [kept, went, heard.reports],
    [[null, null], ['on', 'on after failure'], [['HTTP 500', { action: 'skip who you are in the tracker' }]]],
  );
});

void test('#645: a match kept is followed by what comes next, unless the person took it back; a refusal by nothing', async () => {
  const [kept, went] = [[] as (string | null)[], [] as string[]];
  const keep = keepingMatch(makeSource(kept), () => went.push(String(kept.at(-1))));
  await keep('pm-1', makePress());
  await keep(null, makeTakenBack());
  await keep('dev-1');
  await assert.rejects(
    keepingMatch(makeSource(kept, true), () => went.push('never'))('pm-1', makePress()),
    /HTTP 500/u,
  );
  assert.deepEqual(
    [kept, went],
    [
      ['pm-1', null, 'dev-1', 'pm-1'],
      ['pm-1', 'dev-1'],
    ],
  );
});
