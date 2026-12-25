// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy updates itself at night: which release may go in by itself (only one the release marked safe for the night,
 * never past one that is not, never one that just rolled back), when the night is, and the copy's switch with the
 * environment above it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { IDLE, isNight, nightTarget } from '../../src/domain/updates.ts';
import { KeptNightSwitch } from '../channelFakes.ts';
import { makeNight } from '../nightFakes.ts';
import { FakeUpdater, progressOf } from '../updating.ts';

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

test('at night, with the switch turned by nobody yet, the copy starts the newest release by itself', async () => {
  const { night, updater } = makeNight({});
  assert.equal(await night.tick(), '1.6.0');
  assert.deepEqual(updater.started, ['1.6.0']);
});

test('in the day nothing starts, and at night it does', async () => {
  const day = makeNight({ minute: '2026-12-17T11:00' });
  assert.equal(await day.night.tick(), null);
  assert.deepEqual(day.updater.started, []);
});

test('switched off for the copy nothing starts, switched on again the next night tick starts it', async () => {
  const switches = new KeptNightSwitch();
  const { night, updater } = makeNight({ switches });
  await switches.keep(false, 'Lee');
  const off = [await night.tick(), [...updater.started]];
  await switches.keep(true, 'Nadia');
  assert.deepEqual([off, await night.tick()], [[null, []], '1.6.0']);
});

test('the environment overrides the switch both ways', async () => {
  const off = makeNight({ switches: new KeptNightSwitch(true), isOnByCopy: false });
  assert.equal(await off.night.tick(), null);
  const on = makeNight({ switches: new KeptNightSwitch(false), isOnByCopy: true });
  assert.equal(await on.night.tick(), '1.6.0');
});

test('a switch that cannot be read rejects the tick with its reason, and nothing starts', async () => {
  const { night, updater } = makeNight({ switches: new KeptNightSwitch(null, new Error('the database is down')) });
  await assert.rejects(night.tick(), /the database is down/u);
  assert.deepEqual(updater.started, []);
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
