// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When releases came out, in the team's time zone: the registry's moment as a minute of the team's day, read once
 * for good, a failure kept a minute (a fake source of moments, never the network).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { KEPT } from '../../src/infrastructure/registry.ts';
import { KeptReleaseTimes } from '../../src/infrastructure/releaseTimes.ts';
import { KnownReleaseTimes } from '../updating.ts';

/** Moments from a table (a release not in it: none said), or a failure; what was asked kept in `known`. */
function momentsOf(answer: Readonly<Record<string, string>> | Error) {
  const known = new KnownReleaseTimes(answer);
  return { known, createdAt: (version: string) => known.releasedAt(version) };
}

test("a release's moment is said to the minute in the team's time zone, and none when it is not a moment", async () => {
  const moments = momentsOf({ '0.8.0': '2026-12-16T19:40:12.5Z', '0.9.0': 'yesterday' });
  const kyiv = new KeptReleaseTimes(moments, { zone: () => 'Europe/Kyiv' });
  const tokyo = new KeptReleaseTimes(moments, { zone: () => 'Asia/Tokyo' });
  assert.deepEqual(
    [
      await kyiv.releasedAt('0.8.0'),
      await tokyo.releasedAt('0.8.0'),
      await kyiv.releasedAt('0.9.0'),
      await kyiv.releasedAt('1.0.0'),
    ],
    ['2026-12-16T21:40', '2026-12-17T04:40', null, null],
  );
});

test('a moment read is kept for good, and a failure is asked again after a minute', async () => {
  let now = 1_000_000;
  const moments = momentsOf({ '0.8.0': '2026-12-16T19:40:12Z' });
  const times = new KeptReleaseTimes(moments, { zone: () => 'UTC' }, () => now);
  await times.releasedAt('0.8.0');
  now += 365 * 24 * 60 * 60 * 1000;
  assert.equal(await times.releasedAt('0.8.0'), '2026-12-16T19:40');
  const failing = momentsOf(new Error('the registry timed out'));
  const kept = new KeptReleaseTimes(failing, { zone: () => 'UTC' }, () => now);
  await assert.rejects(kept.releasedAt('0.8.0'), /timed out/u);
  now += KEPT.failed - 1;
  await assert.rejects(kept.releasedAt('0.8.0'), /timed out/u);
  now += 1;
  await assert.rejects(kept.releasedAt('0.8.0'), /timed out/u);
  assert.deepEqual([moments.known.asked, failing.known.asked], [['0.8.0'], ['0.8.0', '0.8.0']]);
});

test('the zone is read at each answer, so a team moved to another zone is answered in it at once', async () => {
  let zone = 'Europe/Kyiv';
  const times = new KeptReleaseTimes(momentsOf({ '0.8.0': '2026-12-16T19:40:12.5Z' }), { zone: () => zone });
  const before = await times.releasedAt('0.8.0');
  zone = 'Asia/Tokyo';
  assert.deepEqual([before, await times.releasedAt('0.8.0')], ['2026-12-16T21:40', '2026-12-17T04:40']);
});
