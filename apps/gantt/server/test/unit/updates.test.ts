// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Updates: only a published release newer than the running version is allowed, Settings' status says what is newer,
 * which step runs and why something is unknown, and the updater runs one update at a time and keeps its progress.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { ReleaseFeed, Upgrade } from '../../src/application/ports.ts';
import { UpdateService } from '../../src/application/updates.ts';
import { KEPT_LINES, UpdateRunner } from '../../src/application/updating.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { IDLE, shownUpdate, stepOf, updateRefusal } from '../../src/domain/updates.ts';
import { KeptReports } from '../serving.ts';
import {
  FakeReleases,
  buttonOf,
  KeptNightRuns,
  FakeUpdater,
  FakeUpgrade,
  makeRunnerPorts,
  progressOf,
  PUBLISHED,
  RUNNING,
  statusOf,
} from '../updating.ts';

/** A runner over the fakes, its steps ending as given. */
function runner(upgrade: Upgrade, feed: ReleaseFeed = new FakeReleases()) {
  const reporter = new KeptReports();
  return { runner: new UpdateRunner(makeRunnerPorts(feed, upgrade, reporter)), reporter };
}

test('an update is allowed only to a published release newer than the running version', () => {
  const published = PUBLISHED;
  const refusal = (target: string): string | null => updateRefusal({ target, running: '1.4.0', published });
  assert.deepEqual(['1.10.0', '1.5.0', '1.3.0', '1.4.0', '9.0.0', '1.10.0-updater', 'latest'].map(refusal), [
    null,
    null,
    '1.3.0 is not newer than the running 1.4.0',
    '1.4.0 is not newer than the running 1.4.0',
    '9.0.0 is not a published release',
    '1.10.0-updater is not a published release',
    'latest is not a published release',
  ]);
});

test('a line of the upgrade names its step, and no other line does', () => {
  assert.deepEqual(
    ['upgrade: step download', 'upgrade: step backup', 'upgrade: step restart', 'upgrade: step dance', 'pulling'].map(
      stepOf,
    ),
    ['download', 'backup', 'restart', null, null],
  );
});

test('Settings is shown the step while it runs, then done from the old version, or rolled back to it', () => {
  assert.deepEqual(
    [
      shownUpdate(IDLE),
      shownUpdate(progressOf({ state: 'running' })),
      shownUpdate(progressOf({ state: 'running', step: 'restart' })),
      shownUpdate(progressOf({ state: 'done' })),
      shownUpdate(progressOf({ state: 'rolledBack' })),
      shownUpdate(progressOf({ state: 'failed' })),
      shownUpdate(progressOf({ state: 'idle' })),
    ],
    [
      null,
      { step: 'download', version: '1.5.0' },
      { step: 'restart', version: '1.5.0' },
      { outcome: 'done', from: '1.4.0' },
      { outcome: 'rolledBack', version: '1.5.0' },
      { outcome: 'rolledBack', version: '1.5.0' },
      null,
    ],
  );
});

test('Settings is told the running version, a newer release by number, its notes, the button and the step', async () => {
  const updater = new FakeUpdater();
  await updater.start('1.5.0');
  const status = await new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater)).status();
  assert.deepEqual(status, statusOf({ update: { step: 'backup', version: '1.5.0' } }));
});

test('a copy without an updater is updated by command, and nothing newer means no release offered', async () => {
  const status = await new UpdateService(RUNNING, new FakeReleases(['1.3.0', '1.4.0']), null).status();
  assert.deepEqual([status.latest, status.by, status.update, status.night], [null, 'command', null, null]);
});

test('a newest release not marked for the night is said to need steps by hand', async () => {
  const feed = new FakeReleases(['1.4.0', '1.5.0', '1.5.0-night', '1.6.0']);
  const status = await new UpdateService(RUNNING, feed, buttonOf(new FakeUpdater())).status();
  assert.deepEqual(status.latest, {
    version: '1.6.0',
    notesUrl: 'https://example.test/releases/vikha-v1.6.0',
    manual: true,
  });
});

test("the copy's own settings lock the night switch at their value, both ways", async () => {
  const shown = async (isOnByCopy: boolean): Promise<unknown> =>
    (await new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater(), { isOnByCopy })).status()).night;
  assert.deepEqual(
    [await shown(false), await shown(true)],
    [
      { locked: true, on: false, last: null, missed: null },
      { locked: true, on: true, last: null, missed: null },
    ],
  );
});

test('the night update that brought the running version is shown, one that brought another is not', async () => {
  const shown = async (version: string): Promise<unknown> => {
    const log = new KeptNightRuns([{ version, at: '2026-12-17T03:10' }]);
    return (await new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater(), { log })).status()).night;
  };
  assert.deepEqual(
    [await shown('1.4.0'), await shown('1.3.0')],
    [
      { locked: false, on: true, last: { version: '1.4.0', at: '2026-12-17T03:10' }, missed: null },
      { locked: false, on: true, last: null, missed: null },
    ],
  );
});

test('a night log that cannot be read is said in the status, and the switch is still shown', async () => {
  const log = new KeptNightRuns([], new Error('the database is down'));
  const status = await new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater(), { log })).status();
  assert.deepEqual(
    [status.night, status.problem],
    [{ locked: false, on: true, last: null, missed: null }, 'the last night update is unknown: the database is down'],
  );
});

test('a registry or an updater that cannot be read is said in the status, never dropped', async () => {
  const feed = new FakeReleases(new Error('the registry does not let anyone read ghcr.io/x: the image is not public'));
  const status = await new UpdateService(
    RUNNING,
    feed,
    buttonOf(new FakeUpdater(new Error('connect ECONNREFUSED'))),
  ).status();
  assert.deepEqual([status.latest, status.update], [null, null]);
  assert.equal(
    status.problem,
    'the newest release is unknown: the registry does not let anyone read ghcr.io/x: the image is not public; ' +
      'the updater did not answer: connect ECONNREFUSED',
  );
});

test('the button starts the updater for a newer published release', async () => {
  const updater = new FakeUpdater();
  const progress = await new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater)).start('1.5.0');
  assert.deepEqual([progress.state, progress.target, updater.started], ['running', '1.5.0', ['1.5.0']]);
});

test('the app refuses a downgrade, an unpublished version, and any update of a copy without an updater', async () => {
  const updater = new FakeUpdater();
  const service = new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater));
  await assert.rejects(service.start('1.3.0'), new RefusedError('1.3.0 is not newer than the running 1.4.0'));
  await assert.rejects(service.start('2.0.0'), new RefusedError('2.0.0 is not a published release'));
  await assert.rejects(
    new UpdateService(RUNNING, new FakeReleases(), null).start('1.5.0'),
    new RefusedError('this copy is updated by command, in its folder: bash upgrade.sh 1.5.0'),
  );
  assert.deepEqual(updater.started, []);
});

test('the updater runs a newer published release, follows its steps and keeps what they said', async () => {
  const upgrade = new FakeUpgrade();
  const { runner: run } = runner(upgrade);
  assert.deepEqual(await run.request('1.10.0'), progressOf({ state: 'running', target: '1.10.0' }));
  await run.done;
  assert.deepEqual(run.progress(), {
    state: 'done',
    target: '1.10.0',
    from: '1.4.0',
    step: 'backup',
    lines: ['upgrade: step download', 'upgrade: pulling 1.10.0', 'upgrade: step backup', 'upgrade: done'],
  });
  assert.deepEqual(upgrade.ran, ['1.10.0']);
});

test('the updater refuses a version that is not a published release and a downgrade, and runs nothing', async () => {
  const upgrade = new FakeUpgrade();
  const { runner: run } = runner(upgrade);
  await assert.rejects(run.request('7.0.0'), new RefusedError('7.0.0 is not a published release'));
  await assert.rejects(run.request('1.3.0'), new RefusedError('1.3.0 is not newer than the running 1.4.0'));
  await assert.rejects(run.request('1.4.0'), new RefusedError('1.4.0 is not newer than the running 1.4.0'));
  assert.deepEqual([upgrade.ran, run.progress().state], [[], 'idle']);
});

test('a second update is refused while one runs, and allowed once it ended', async () => {
  const { runner: run } = runner(new FakeUpgrade());
  const first = run.request('1.5.0');
  await assert.rejects(run.request('1.10.0'), new RefusedError('an update is already being checked or run'));
  await first;
  await run.done;
  assert.equal((await run.request('1.10.0')).target, '1.10.0');
});

test('a release that did not start ends rolled back, and steps that could not run end failed and reported', async () => {
  const back = runner(new FakeUpgrade('rolledBack')).runner;
  await back.request('1.5.0');
  await back.done;
  assert.equal(back.progress().state, 'rolledBack');
  const { runner: broken, reporter } = runner(new FakeUpgrade(new Error('spawn bash ENOENT')));
  await broken.request('1.5.0');
  await broken.done;
  assert.deepEqual(
    broken.progress(),
    progressOf({ state: 'failed', lines: ['the update could not run: spawn bash ENOENT'] }),
  );
  assert.deepEqual(reporter.reports[0]?.[1], { source: 'updater', target: '1.5.0' });
});

test('steps that fail with something other than an error end failed, and say what they were given', async () => {
  const why: unknown = 'disk full';
  const thrown: Upgrade = {
    run: () => {
      throw why;
    },
  };
  const { runner: run, reporter } = runner(thrown);
  await run.request('1.5.0');
  await run.done;
  assert.deepEqual(run.progress(), progressOf({ state: 'failed', lines: ['the update could not run: disk full'] }));
  assert.deepEqual(reporter.reports, [['disk full', { source: 'updater', target: '1.5.0' }]]);
});

test('a registry that cannot be read fails the request, and another may follow', async () => {
  const { runner: run } = runner(new FakeUpgrade(), new FakeReleases(new Error('the registry could not be reached')));
  await assert.rejects(run.request('1.5.0'), /the registry could not be reached/u);
  await assert.rejects(run.request('1.5.0'), /the registry could not be reached/u);
});

test('only the last lines of a long run are kept', async () => {
  const many: Upgrade = {
    run: (_version, say) => {
      for (let i = 0; i < KEPT_LINES + 5; i += 1) say(`line ${String(i)}`);
      return Promise.resolve('done');
    },
  };
  const { runner: run } = runner(many);
  await run.request('1.5.0');
  await run.done;
  const lines = run.progress().lines;
  assert.deepEqual([lines.length, lines[0], lines.at(-1)], [200, 'line 5', 'line 204']);
});

test('a check asks the releases now: a newer one is offered, none newer offers nothing, a failure says why', async () => {
  const found = new FakeReleases();
  const none = new FakeReleases(['1.3.0', '1.4.0']);
  const statuses = [
    await new UpdateService(RUNNING, found, buttonOf(new FakeUpdater())).check(),
    await new UpdateService(RUNNING, none, null).check(),
  ];
  assert.deepEqual(
    [statuses.map((status) => status.latest?.version ?? null), found.checked, none.checked],
    [['1.10.0', null], 1, 1],
  );
  const timedOut = new Error('connect ETIMEDOUT');
  await assert.rejects(new UpdateService(RUNNING, new FakeReleases(timedOut), null).check(), {
    message: 'the releases could not be read: connect ETIMEDOUT',
    cause: timedOut,
  });
});
