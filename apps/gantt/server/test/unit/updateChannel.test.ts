// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's update channel through its use cases (#374): Settings shows the channel and what it offers, a person's
 * choice is kept with who made it and followed by the next check, the environment decides over it, the button and
 * the night install an edge build, and the updater checks an edge build against the running one.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { UpdateService } from '../../src/application/updates.ts';
import { UpdateRunner } from '../../src/application/updating.ts';
import type { Build, Channel } from '../../src/domain/channels.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { FakeBuilds, KeptChannel, makeEdgeBuild } from '../channelFakes.ts';
import { makeNight } from '../nightFakes.ts';
import { KeptReports } from '../serving.ts';
import {
  buttonOf,
  FakeReleases,
  FakeUpdater,
  FakeUpgrade,
  FixedVersion,
  KeptNightRuns,
  KnownReleaseTimes,
  RUNNING,
} from '../updating.ts';

/** The tags with an edge build newer than the running 1.4.0 (abc1234), marked for the night, and release 1.5.0. */
const TAGS = ['1.4.0', '1.5.0', '1.5.0-night', 'edge', 'edge-def5678', 'edge-def5678-night'] as const;

/** The registry's builds: `edge` names def5678, built after the running one. */
function makeBuilds(edge: Build = makeEdgeBuild()): FakeBuilds {
  return new FakeBuilds({ edge, 'edge-def5678': edge });
}

/** The service over a copy with the button on this channel (chosen, or by the environment), these tags and builds. */
function serviceOn(chosen: Channel | null, over: Parameters<typeof buttonOf>[1] = {}, tags: readonly string[] = TAGS) {
  const channels = new KeptChannel(
    chosen === null ? null : { channel: chosen, by: 'Nadia', at: '2026-12-19T10:00:00Z' },
  );
  const updater = new FakeUpdater();
  const button = buttonOf(updater, { channels, builds: makeBuilds(), ...over });
  return { service: new UpdateService(RUNNING, new FakeReleases(tags), button), updater, channels };
}

test('AC2: on Stable the copy is offered the newest release, as before any channel', async () => {
  const status = await serviceOn('stable').service.status();
  assert.deepEqual(
    [status.latest, status.channel],
    [
      { version: '1.5.0', notesUrl: 'https://example.test/releases/vikha-v1.5.0', manual: false },
      { value: 'stable', locked: false, by: 'Nadia', at: '2026-12-19T10:00:00Z' },
    ],
  );
});

test('AC3: on Edge the copy is offered the newest edge build by its commit, when it is newer than the running one', async () => {
  const status = await serviceOn('edge').service.status();
  assert.deepEqual(
    [status.latest, status.problem],
    [{ version: 'edge-def5678', notesUrl: 'https://example.test/commit/def5678', manual: false }, null],
  );
});

test('AC3: on Edge nothing is offered when the edge build is the running one, older, or not published yet', async () => {
  const offered = async (edge: Build, tags: readonly string[] = TAGS): Promise<unknown> =>
    (await serviceOn('edge', { builds: makeBuilds(edge) }, tags).service.status()).latest;
  assert.deepEqual(
    [
      await offered(makeEdgeBuild({ build: 'abc1234' })),
      await offered(makeEdgeBuild({ builtAt: '2026-11-30T10:00:00Z' })),
      await offered(makeEdgeBuild(), ['1.4.0', 'edge']),
    ],
    [null, null, null],
  );
});

test('AC3: an edge build past a breaking change, not marked for the night, is offered for the button only', async () => {
  const status = await serviceOn('edge', {}, ['1.4.0', 'edge', 'edge-def5678']).service.status();
  assert.equal(status.latest?.manual, true);
});

test('AC4: a person switching the channel is kept with who made it, and the next check follows it', async () => {
  const { service, channels } = serviceOn(null);
  const before = (await service.status()).latest?.version;
  const chosen = await service.choose('edge', 'Omar');
  const after = (await service.check()).latest?.version;
  await service.choose('stable', 'Omar');
  const back = (await service.status()).latest?.version;
  assert.deepEqual(
    [before, chosen, channels.chosen?.by, after, back],
    [
      '1.5.0',
      { value: 'edge', locked: false, by: 'Omar', at: '2026-12-20T15:00:00Z' },
      'Omar',
      'edge-def5678',
      '1.5.0',
    ],
  );
});

test('AC5: the environment decides the channel over the choice kept, Settings says so, and a switch is refused', async () => {
  const { service } = serviceOn('stable', { byCopy: 'edge' });
  const status = await service.status();
  await assert.rejects(service.choose('stable', 'Omar'), (error: unknown) => error instanceof RefusedError);
  assert.deepEqual(
    [status.channel, status.latest?.version],
    [{ value: 'edge', locked: true, by: null, at: null }, 'edge-def5678'],
  );
});

test('a copy updated by command has no channel to show or choose', async () => {
  const service = new UpdateService(RUNNING, new FakeReleases(TAGS), null);
  const status = await service.status();
  await assert.rejects(service.choose('edge', 'Omar'), /updated by command/u);
  assert.deepEqual([status.channel, status.latest?.version], [null, '1.5.0']);
});

test('a channel or an edge build that cannot be read is said in the status, never dropped', async () => {
  const channels = new KeptChannel(null, new Error('the database is down'));
  const unread = await serviceOn(null, { channels }).service.status();
  const lost = await serviceOn('edge', {
    builds: new FakeBuilds(new Error('the registry timed out')),
  }).service.status();
  assert.deepEqual(
    [unread.channel, unread.problem, lost.latest, lost.problem],
    [
      null,
      'the update channel is unknown: the database is down; whether the night update ran is unknown: the database is down',
      null,
      'the newest edge build is unknown: the registry timed out; whether the night update ran is unknown: the registry timed out',
    ],
  );
});

test('AC3: the button starts an edge build newer than the running one, and refuses one that is not', async () => {
  const { service, updater } = serviceOn('edge');
  await service.start('edge-def5678');
  await assert.rejects(service.start('edge-fed8765'), /edge-fed8765 is not a published edge build/u);
  assert.deepEqual(updater.started, ['edge-def5678']);
});

test('AC2: on Stable an edge build is not started, chosen by a person, by the environment or by nobody', async () => {
  const copies = [serviceOn('stable'), serviceOn('edge', { byCopy: 'stable' }), serviceOn(null)];
  const said = await Promise.all(
    copies.map(({ service }) => service.start('edge-def5678').then(String, (error: unknown) => String(error))),
  );
  const refused = 'RefusedError: edge-def5678 is an edge build, and this copy follows Stable';
  assert.deepEqual([said, copies.flatMap(({ updater }) => updater.started)], [[refused, refused, refused], []]);
});

test('AC3: a night update missed on Edge names the edge build marked for the night that was out a whole night', async () => {
  const times = new KnownReleaseTimes({ 'edge-def5678': '2026-12-16T21:40' });
  const status = await serviceOn('edge', { times, now: '2026-12-17T09:00' }).service.status();
  assert.equal(status.night?.missed, 'edge-def5678');
});

test('the night update that brought the running edge build is shown', async () => {
  const log = new KeptNightRuns([{ version: 'edge-abc1234', at: '2026-12-17T03:10' }]);
  const status = await serviceOn('edge', { log }).service.status();
  assert.deepEqual(status.night?.last, { version: 'edge-abc1234', at: '2026-12-17T03:10' });
});

/** The night job on this channel, at 03:10, over these tags and the edge build def5678. */
function nightOn(channel: Channel, tags: readonly string[] = TAGS) {
  return makeNight({ channel, tags, builds: makeBuilds() });
}

test('AC3: the night update installs the edge build on Edge, the release on Stable', async () => {
  const [edge, stable] = [nightOn('edge'), nightOn('stable')];
  assert.deepEqual([await edge.night.tick(), await stable.night.tick()], ['edge-def5678', '1.5.0']);
});

test('AC2: the night on Stable stops before the first release a person must install, and still brings the one before it', async () => {
  const { night } = nightOn('stable', ['1.4.0', '1.5.0', '1.5.0-night', '1.6.0']);
  assert.equal(await night.tick(), '1.5.0');
});

test('AC3: the night update never installs an edge build past a breaking change', async () => {
  const { night, updater } = nightOn('edge', ['1.4.0', 'edge', 'edge-def5678']);
  assert.equal(await night.tick(), null);
  assert.deepEqual(updater.started, []);
});

test('AC3: on Edge the night never carries a copy past a release a person must install, only the button does', async () => {
  const { night, updater } = nightOn('edge', [...TAGS, '1.6.0']);
  const after = nightOn('edge', ['1.3.0', ...TAGS]);
  assert.deepEqual([await night.tick(), updater.started, await after.night.tick()], [null, [], 'edge-def5678']);
});

/** The updater's runner over a copy whose `.env` names this tag, with the builds `edge-abc1234` and `edge-def5678`. */
function runnerOn(running: string) {
  const builds = new FakeBuilds({
    '1.4.0': makeEdgeBuild({ build: '9f9f9f9', builtAt: '2026-11-20T10:00:00Z' }),
    'edge-abc1234': makeEdgeBuild({ build: 'abc1234', builtAt: '2026-12-01T10:00:00Z' }),
    'edge-def5678': makeEdgeBuild(),
  });
  const ports = { feed: new FakeReleases([...TAGS, 'edge-abc1234']), builds, upgrade: new FakeUpgrade() };
  return new UpdateRunner({ ...ports, own: RUNNING, running: new FixedVersion(running), reporter: new KeptReports() });
}

test('AC3: the updater runs an edge build only over an older build, checked against the registry', async () => {
  const said = async (running: string, target: string): Promise<string> =>
    runnerOn(running)
      .request(target)
      .then(
        (progress) => `started from ${progress.from ?? ''}`,
        (error: unknown) => (error instanceof RefusedError ? error.message : 'not refused'),
      );
  assert.deepEqual(
    [
      await said('1.4.0', 'edge-def5678'),
      await said('edge-abc1234', 'edge-def5678'),
      await said('edge-def5678', 'edge-abc1234'),
      await said('edge-abc1234', '1.5.0'),
      await said('edge-0000000', 'edge-def5678'),
    ],
    [
      'started from 1.4.0',
      'started from edge-abc1234',
      'edge-abc1234 is not newer than the running build def5678',
      'started from edge-abc1234',
      'the running edge-0000000 is not a published build',
    ],
  );
});
