// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy on a build made on its own machine (`VIKHA_VERSION=local`, #400): a person's button brings it back to a
 * release or an edge build newer than what it was built from, never to older code, and no night update touches it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { UpdateService } from '../../src/application/updates.ts';
import { UpdateRunner } from '../../src/application/updating.ts';
import { isUnpublished, type Build } from '../../src/domain/channels.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { FakeBuilds, makeEdgeBuild, makeLocalBuild } from '../channelFakes.ts';
import { makeNight } from '../nightFakes.ts';
import { KeptReports } from '../serving.ts';
import {
  buttonOf,
  FakeReleases,
  FakeUpdater,
  FakeUpgrade,
  FixedVersion,
  KnownReleaseTimes,
  RUNNING,
} from '../updating.ts';

/** Releases on both sides of 1.4.0 and an edge build, all marked for the night. */
const TAGS = ['1.3.0', '1.4.0', '1.5.0', '1.5.0-night', 'edge', 'edge-def5678', 'edge-def5678-night'] as const;

/** The registry's builds: `edge` names def5678; it knows no `local`. */
function makeBuilds(): FakeBuilds {
  return new FakeBuilds({ edge: makeEdgeBuild(), 'edge-def5678': makeEdgeBuild() });
}

/** What the updater of a copy on `local`, itself this build, answers a request for the target. */
async function answered(target: string, own: Build = makeLocalBuild()): Promise<string> {
  const ports = { feed: new FakeReleases(TAGS), builds: makeBuilds(), upgrade: new FakeUpgrade() };
  const runner = new UpdateRunner({ ...ports, own, running: new FixedVersion('local'), reporter: new KeptReports() });
  return runner.request(target).then(
    (progress) => `started from ${progress.from ?? ''}`,
    (error: unknown) => (error instanceof RefusedError ? error.message : 'not refused'),
  );
}

test('the updater brings a local build to a release newer than the version it was built from, and to no other', async () => {
  assert.deepEqual(
    [await answered('1.5.0'), await answered('1.4.0'), await answered('1.3.0'), await answered('9.0.0')],
    [
      'started from local',
      '1.4.0 is not newer than the running 1.4.0',
      '1.3.0 is not newer than the running 1.4.0',
      '9.0.0 is not a published release',
    ],
  );
});

test('the updater brings a local build to an edge build made after it, and to none made before it', async () => {
  const later = makeLocalBuild({ builtAt: '2026-12-03T10:00:00Z' });
  assert.deepEqual(
    [await answered('edge-def5678'), await answered('edge-def5678', later)],
    ['started from local', 'edge-def5678 is not newer than the running build def0123+changes'],
  );
});

test('an updater that is itself a published build does not vouch for a local one', async () => {
  assert.equal(await answered('1.5.0', RUNNING), 'the running local is not a published build');
});

test('a build is unpublished when its commit carries a mark, whatever the mark says', () => {
  assert.deepEqual(
    ['abc1234', 'abc1234+changes', 'abc1234+local', ''].map((build) => isUnpublished(makeLocalBuild({ build }))),
    [false, true, true, false],
  );
});

test('Settings offers a local build the newer release and says no night update was missed', async () => {
  const running = { ...RUNNING, ...makeLocalBuild() };
  const times = new KnownReleaseTimes({ '1.5.0': '2026-12-01T10:00' });
  const button = buttonOf(new FakeUpdater(), { builds: makeBuilds(), times });
  const status = await new UpdateService(running, new FakeReleases(TAGS), button).status();
  assert.deepEqual([status.latest?.version, status.night?.missed, status.problem], ['1.5.0', null, null]);
});

test('no night update replaces a local build, on Stable or Edge, even with night updates switched on', async () => {
  const running = makeLocalBuild();
  const nightOf = (channel: 'stable' | 'edge', over: { readonly running?: Build }) =>
    makeNight({ channel, tags: TAGS, builds: makeBuilds(), isOnByCopy: true, ...over }).night.tick();
  assert.deepEqual(
    [
      await nightOf('stable', { running }),
      await nightOf('edge', { running }),
      await nightOf('stable', {}),
      await nightOf('edge', {}),
    ],
    [null, null, '1.5.0', 'edge-def5678'],
  );
});
