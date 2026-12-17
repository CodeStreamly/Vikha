// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy updates itself at night: which release may go in by itself (only one the release marked safe for the night,
 * never past one that is not, never one that just rolled back), when the night is, and the switch in the settings
 * with the environment above it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Clock, SettingsStore } from '../../src/application/ports.ts';
import { NightUpdates } from '../../src/application/nightUpdates.ts';
import { IDLE, isNight, nightTarget } from '../../src/domain/updates.ts';
import { FakeReleases, FakeUpdater, KeptNightRuns, progressOf } from '../updating.ts';
import type { Settings } from '@vikha/domain';

/** A clock stopped at a minute of the team's day. */
function clockAt(minute: string): Clock {
  return { today: () => minute.slice(0, 10), minute: () => minute };
}

/** Settings as saved, or none saved yet. */
function settingsOf(saved: Settings | null): SettingsStore {
  const kept = saved === null ? null : { settings: saved, version: 1 };
  return { read: () => Promise.resolve(kept), keep: () => Promise.reject(new Error('not kept here')) };
}

/** A night job over a copy running 1.4.0 with these tags, at this minute, with these settings and environment. */
function makeNight(over: {
  readonly tags?: readonly string[];
  readonly minute?: string;
  readonly saved?: Settings | null;
  readonly isOnByCopy?: boolean | null;
  readonly updater?: FakeUpdater;
}): { readonly night: NightUpdates; readonly updater: FakeUpdater; readonly log: KeptNightRuns } {
  const updater = over.updater ?? new FakeUpdater();
  const log = new KeptNightRuns();
  const night = new NightUpdates({
    feed: new FakeReleases(over.tags ?? ['1.4.0', '1.5.0', '1.5.0-night', '1.6.0', '1.6.0-night']),
    updater,
    clock: clockAt(over.minute ?? '2026-12-17T03:10'),
    settings: settingsOf(over.saved ?? null),
    running: '1.4.0',
    isOnByCopy: over.isOnByCopy ?? null,
    log,
  });
  return { night, updater, log };
}

const TARGETS = [
  { tags: ['1.4.0', '1.5.0', '1.5.0-night', '1.6.0', '1.6.0-night'], expected: '1.6.0', why: 'the newest release' },
  { tags: ['1.4.0'], expected: null, why: 'nothing newer' },
  { tags: ['1.3.0', '1.4.0', 'latest', '1.5.0-updater'], expected: null, why: 'tags that are no release' },
  { tags: ['1.5.0', '1.5.0-night', '1.6.0'], expected: '1.5.0', why: 'up to a release not marked for the night' },
  { tags: ['1.5.0', '1.6.0', '1.6.0-night'], expected: null, why: 'the next release is not marked' },
  { tags: ['1.3.0', '1.4.0', '1.10.0', '1.10.0-night'], expected: '1.10.0', why: 'an unmarked release already passed' },
  { tags: ['1.6.0', '1.5.0', '1.5.0-night', '1.4.0'], expected: '1.5.0', why: 'the registry lists the newest first' },
] as const;

for (const { tags, expected, why } of TARGETS) {
  test(`a release goes in by itself only when it and those before it are marked for the night: ${why}`, () => {
    assert.equal(nightTarget({ running: '1.4.0', published: tags, last: IDLE }), expected);
  });
}

test('a release that rolled back or failed tonight is not tried again by itself, and nothing starts over a run', () => {
  const published = ['1.4.0', '1.5.0', '1.5.0-night'];
  assert.equal(nightTarget({ running: '1.4.0', published, last: progressOf({ state: 'rolledBack' }) }), null);
  assert.equal(nightTarget({ running: '1.4.0', published, last: progressOf({ state: 'failed' }) }), null);
  assert.equal(nightTarget({ running: '1.4.0', published, last: progressOf({ state: 'running' }) }), null);
  assert.equal(nightTarget({ running: '1.4.0', published, last: progressOf({ state: 'done' }) }), '1.5.0');
  const olderFailed = progressOf({ state: 'rolledBack', target: '1.4.1' });
  assert.equal(nightTarget({ running: '1.4.0', published, last: olderFailed }), '1.5.0');
});

const MINUTES = [
  ['2026-12-17T01:59', false],
  ['2026-12-17T02:00', true],
  ['2026-12-17T04:59', true],
  ['2026-12-17T05:00', false],
  ['2026-12-17T14:00', false],
] as const;

for (const [minute, isNightThen] of MINUTES) {
  test(`the night is from 02:00 to 05:00 in the team's time zone: ${minute}`, () => {
    assert.equal(isNight(minute), isNightThen);
  });
}

test('at night, with nothing saved, the copy starts the newest release by itself', async () => {
  const { night, updater } = makeNight({});
  assert.equal(await night.tick(), '1.6.0');
  assert.deepEqual(updater.started, ['1.6.0']);
});

test('in the day nothing starts, and at night it does', async () => {
  const day = makeNight({ minute: '2026-12-17T11:00' });
  assert.equal(await day.night.tick(), null);
  assert.deepEqual(day.updater.started, []);
});

test('switched off in Settings nothing starts, switched on again it does', async () => {
  const off = makeNight({ saved: { autoUpdate: false } });
  assert.equal(await off.night.tick(), null);
  const on = makeNight({ saved: { autoUpdate: true } });
  assert.equal(await on.night.tick(), '1.6.0');
});

test('the environment overrides the setting both ways', async () => {
  const off = makeNight({ saved: { autoUpdate: true }, isOnByCopy: false });
  assert.equal(await off.night.tick(), null);
  const on = makeNight({ saved: { autoUpdate: false }, isOnByCopy: true });
  assert.equal(await on.night.tick(), '1.6.0');
});

test('a release not marked for the night, a breaking one, waits for the button', async () => {
  const { night, updater } = makeNight({ tags: ['1.4.0', '1.5.0'] });
  assert.equal(await night.tick(), null);
  assert.deepEqual(updater.started, []);
});

test('the next night tick does not start the same update again while it runs', async () => {
  const { night, updater } = makeNight({});
  await night.tick();
  assert.equal(await night.tick(), null);
  assert.deepEqual(updater.started, ['1.6.0']);
});

test('an updater that cannot be reached rejects the tick with its reason', async () => {
  const { night } = makeNight({ updater: new FakeUpdater(new Error('updater down')) });
  await assert.rejects(night.tick(), /updater down/u);
});

test('a night start is kept with its version and minute, and a night that starts nothing keeps nothing', async () => {
  const started = makeNight({});
  await started.night.tick();
  const idle = makeNight({ minute: '2026-12-17T14:00' });
  await idle.night.tick();
  assert.deepEqual([started.log.runs, idle.log.runs], [[{ version: '1.6.0', at: '2026-12-17T03:10' }], []]);
});
