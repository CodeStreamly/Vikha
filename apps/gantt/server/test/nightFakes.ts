// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The night job over fakes: a copy running 1.4.0, at 03:10 unless told otherwise, on the channel and builds given.
 */
import type { Settings } from '@vikha/domain';
import { NightUpdates } from '../src/application/nightUpdates.ts';
import type { BuildFeed } from '../src/application/ports.ts';
import type { Build, Channel } from '../src/domain/channels.ts';
import { FakeBuilds, KeptChannel } from './channelFakes.ts';
import { clockAt, FakeReleases, FakeUpdater, KeptNightRuns, fakeSettings, RUNNING } from './updating.ts';

/** What a night job is made over; each left out takes the default its field names. */
interface NightOver {
  readonly tags?: readonly string[];
  readonly minute?: string;
  readonly saved?: Settings | null;
  readonly isOnByCopy?: boolean | null;
  readonly updater?: FakeUpdater;
  readonly channel?: Channel | null;
  readonly builds?: BuildFeed;
  readonly running?: Build;
}

/** A night job with these tags (by default 1.5.0 and 1.6.0, both marked), settings, environment and channel. */
export function makeNight(over: NightOver): {
  readonly night: NightUpdates;
  readonly updater: FakeUpdater;
  readonly log: KeptNightRuns;
} {
  const updater = over.updater ?? new FakeUpdater();
  const log = new KeptNightRuns();
  const night = new NightUpdates({
    feed: new FakeReleases(over.tags ?? ['1.4.0', '1.5.0', '1.5.0-night', '1.6.0', '1.6.0-night']),
    updater,
    clock: clockAt(over.minute ?? '2026-12-17T03:10'),
    settings: fakeSettings(over.saved ?? null),
    running: over.running ?? RUNNING,
    channel: { byCopy: over.channel ?? null, store: new KeptChannel() },
    builds: over.builds ?? new FakeBuilds(),
    isOnByCopy: over.isOnByCopy ?? null,
    log,
  });
  return { night, updater, log };
}
