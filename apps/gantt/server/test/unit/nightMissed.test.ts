// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A missed night update: a release that may go in at night was out over a whole night (02:00 to 05:00 in the team's
 * time zone) and the copy still runs an older version, so the machine was off or asleep then; Settings is told so,
 * beside the button that still offers the release.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { UpdateService } from '../../src/application/updates.ts';
import { firstNightEnd, IDLE, nightMissed, nightTarget, type UpdateProgress } from '../../src/domain/updates.ts';
import { KeptNightSwitch } from '../channelFakes.ts';
import { buttonOf, FakeReleases, FakeUpdater, KnownReleaseTimes, progressOf, RUNNING } from '../updating.ts';

/** The tags of the table: 1.5.0 is newer than the running 1.4.0 and marked for the night. */
const MARKED = ['1.4.0', '1.5.0', '1.5.0-night'] as const;

/** What a row changes of the facts: night updates off, other tags, or the updater's last run. */
interface Over {
  readonly isOn?: boolean;
  readonly published?: readonly string[];
  readonly last?: UpdateProgress;
}

/** A row of the table: why, when the release came out, now, the version said missed (null: none), what else. */
type Row = readonly [why: string, released: string | null, now: string, missed: string | null, over?: Over];

const UPDATING = progressOf({ state: 'running', target: '1.5.0' });
const ROLLED_BACK = progressOf({ state: 'rolledBack', target: '1.5.0' });

const ROWS: readonly Row[] = [
  ['out in the evening, the night not over yet', '2026-12-16T21:40', '2026-12-17T04:59', null],
  ['out in the evening, the night over', '2026-12-16T21:40', '2026-12-17T05:00', '1.5.0'],
  ['out in the evening, seen a day later', '2026-12-16T21:40', '2026-12-18T09:00', '1.5.0'],
  ['out after 02:00, that night was not whole', '2026-12-17T02:30', '2026-12-17T09:00', null],
  ['out at 02:00 sharp, the whole night ahead', '2026-12-17T02:00', '2026-12-17T05:00', '1.5.0'],
  ['out at 02:30, the next night over', '2026-12-17T02:30', '2026-12-18T05:00', '1.5.0'],
  ['out on the last day of the year', '2026-12-31T22:00', '2027-01-01T05:00', '1.5.0'],
  ['out in the morning, the night ahead', '2026-12-17T09:00', '2026-12-17T23:00', null],
  ['an update running', '2026-12-16T21:40', '2026-12-18T09:00', null, { last: UPDATING }],
  [
    'the night update rolled back, which Settings says instead',
    '2026-12-16T21:40',
    '2026-12-18T09:00',
    null,
    { last: ROLLED_BACK },
  ],
  ['night updates off', '2026-12-16T21:40', '2026-12-18T09:00', null, { isOn: false }],
  [
    'a release not marked for the night waits for the button',
    '2026-12-16T21:40',
    '2026-12-18T09:00',
    null,
    { published: ['1.4.0', '1.5.0'] },
  ],
  ['nothing newer', null, '2026-12-18T09:00', null, { published: ['1.4.0'] }],
  ['the release time unknown', null, '2026-12-18T09:00', null],
];

test('a night update is missed only when a release marked for the night was out over a whole night', () => {
  const said = ROWS.map(([why, released, now, , over = {}]) => {
    const night = { running: '1.4.0', published: over.published ?? MARKED, last: over.last ?? IDLE };
    return [why, nightMissed({ isOn: over.isOn ?? true, target: nightTarget(night), released, now })];
  });
  assert.deepEqual(
    said,
    ROWS.map(([why, , , missed]) => [why, missed]),
  );
});

test('the first whole night from a minute ends at 05:00 that day when it is not yet 02:00, else the next day', () => {
  assert.deepEqual(
    ['2026-12-17T00:10', '2026-12-17T02:00', '2026-12-17T02:01', '2026-12-17T23:59', '2028-02-28T12:00'].map(
      firstNightEnd,
    ),
    ['2026-12-17T05:00', '2026-12-17T05:00', '2026-12-18T05:00', '2026-12-18T05:00', '2028-02-29T05:00'],
  );
});

/** The status of a copy running 1.4.0 whose night release 1.5.0 came out the evening before, now 09:00. */
async function statusWith(over: Parameters<typeof buttonOf>[1] = {}) {
  const times = new KnownReleaseTimes({ '1.5.0': '2026-12-16T21:40' });
  const button = buttonOf(new FakeUpdater(), { times, now: '2026-12-17T09:00', ...over });
  return new UpdateService(RUNNING, new FakeReleases(MARKED), button).status();
}

test('Settings is told the night update to a release out since the evening did not run, and still offered it', async () => {
  const status = await statusWith();
  assert.deepEqual(
    [status.night, status.latest?.version, status.latest?.manual, status.problem],
    [{ locked: false, on: true, last: null, missed: '1.5.0' }, '1.5.0', false, null],
  );
});

test('nothing is said missed while the night is still ahead, or with night updates off either way', async () => {
  const said = [
    await statusWith({ now: '2026-12-17T04:59' }),
    await statusWith({ switches: new KeptNightSwitch(false) }),
    await statusWith({ isOnByCopy: false }),
    await statusWith({ switches: new KeptNightSwitch(true) }),
  ].map((status) => status.night?.missed);
  assert.deepEqual(said, [null, null, null, '1.5.0']);
});

test('only the release the night would bring is asked when it came out, and none when nothing is newer', async () => {
  const times = new KnownReleaseTimes();
  await statusWith({ times });
  const none = new KnownReleaseTimes();
  await new UpdateService(RUNNING, new FakeReleases(['1.4.0']), buttonOf(new FakeUpdater(), { times: none })).status();
  assert.deepEqual([times.asked, none.asked], [['1.5.0'], []]);
});

test('a release time that cannot be read is said in the status, and no night is said missed', async () => {
  const status = await statusWith({ times: new KnownReleaseTimes(new Error('the registry timed out')) });
  assert.deepEqual(
    [status.night?.missed, status.problem],
    [null, 'whether the night update ran is unknown: the registry timed out'],
  );
});

test('nothing is said missed when the releases or the updater cannot be read', async () => {
  const times = new KnownReleaseTimes({ '1.5.0': '2026-12-16T21:40' });
  const down = new Error('down');
  const unread = async (feed: FakeReleases, updater: FakeUpdater): Promise<unknown> =>
    (await new UpdateService(RUNNING, feed, buttonOf(updater, { times })).status()).night?.missed;
  assert.deepEqual(
    [
      await unread(new FakeReleases(down), new FakeUpdater()),
      await unread(new FakeReleases(MARKED), new FakeUpdater(down)),
      times.asked,
    ],
    [null, null, []],
  );
});
