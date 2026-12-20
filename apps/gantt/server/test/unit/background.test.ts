// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Background work: the tracker's sync is a queued job sent every fifteen minutes, and once at start when the tasks
 * were never pulled; a run that fails
 * is reported and handed back to the queue to retry, and a job given up on after every retry is reported once more.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  scheduleSync,
  startBackground,
  startFollowing,
  type BackgroundDeps,
} from '../../src/application/background.ts';
import type { BackgroundJobs, JobName } from '../../src/application/ports.ts';
import { makeNewcomer, openCopy } from '../copying.ts';
import { KeptReports } from '../serving.ts';

/** Add the job's name to the list kept for one kind of call. */
function kept(list: JobName[], name: JobName): Promise<void> {
  list.push(name);
  return Promise.resolve();
}

/** A queue that keeps each worker and schedule it is given, to run them by hand. */
class HeldJobs implements BackgroundJobs {
  readonly runs = new Map<JobName, () => Promise<void>>();
  readonly endings = new Map<JobName, (reason: string) => Promise<void>>();
  readonly schedules: [JobName, string][] = [];
  readonly dropped: JobName[] = [];
  readonly sent: JobName[] = [];

  /** Keep the worker and what it does when the job is given up on. */
  work(name: JobName, run: () => Promise<void>, gaveUp: (reason: string) => Promise<void>): Promise<void> {
    this.runs.set(name, run);
    this.endings.set(name, gaveUp);
    return Promise.resolve();
  }

  /** Keep the schedule. */
  every(name: JobName, cron: string): Promise<void> {
    this.schedules.push([name, cron]);
    return Promise.resolve();
  }

  /** Keep that the schedule was dropped. */
  never(name: JobName): Promise<void> {
    return kept(this.dropped, name);
  }

  /** Keep that one job was sent now. */
  now(name: JobName): Promise<void> {
    return kept(this.sent, name);
  }

  /** Run the kept worker of this job once. */
  run(name: JobName): Promise<void> {
    const run = this.runs.get(name);
    if (run === undefined) throw new RangeError(`no worker for ${name}`);
    return run();
  }

  /** Tell the kept worker of this job that it was given up on for this reason. */
  giveUp(name: JobName, reason: string): Promise<void> {
    const ending = this.endings.get(name);
    if (ending === undefined) throw new RangeError(`no worker for ${name}`);
    return ending(reason);
  }
}

/** What background work needs, over held jobs and kept reports; the tasks were last pulled at `pulled` ('' never). */
function makeDeps(refresh: () => Promise<unknown>, isTrackerSet: boolean, pulled: string): BackgroundDeps & Held {
  const plans = { refresh, pulledAt: () => Promise.resolve(pulled) };
  return { jobs: new HeldJobs(), plans, reporter: new KeptReports(), tracker: isTrackerSet ? 'Trackly' : null };
}

/** The held jobs and the kept reports a test reads back. */
interface Held {
  readonly jobs: HeldJobs;
  readonly reporter: KeptReports;
}

/** Background work started over held jobs, a plan whose refresh answers as `refresh` says, and a tracker or none. */
async function started(
  refresh: () => Promise<unknown>,
  isTrackerSet = true,
  pulled = '2026-12-17T09:00',
): Promise<Held> {
  const deps = makeDeps(refresh, isTrackerSet, pulled);
  await startBackground(deps);
  return deps;
}

test('the tracker sync is sent every fifteen minutes, and its run pulls the tasks again', async () => {
  let refreshes = 0;
  const { jobs, reporter } = await started(() => {
    refreshes += 1;
    return Promise.resolve();
  });
  await jobs.run('tasks-sync');
  assert.deepEqual(
    [jobs.schedules, jobs.dropped, refreshes, reporter.reports],
    [[['tasks-sync', '*/15 * * * *']], [], 1, []],
  );
});

test('without a tracker the sync is never sent by itself, a schedule left from before is dropped, and a sent one still runs', async () => {
  let refreshes = 0;
  const { jobs } = await started(() => {
    refreshes += 1;
    return Promise.resolve();
  }, false);
  await jobs.run('tasks-sync');
  assert.deepEqual([jobs.schedules, jobs.dropped, refreshes], [[], ['tasks-sync'], 1]);
});

test('a sync that fails is reported and fails its job, so the queue retries it', async () => {
  const down = new Error('the tracker did not answer');
  const { jobs, reporter } = await started(() => Promise.reject(down));
  await assert.rejects(jobs.run('tasks-sync'), down);
  assert.deepEqual(reporter.reports, [[down, { source: 'job', job: 'tasks-sync' }]]);
});

test('a sync given up on after every retry is reported with the last reason', async () => {
  const { jobs, reporter } = await started(() => Promise.resolve());
  await jobs.giveUp('tasks-sync', 'the tracker did not answer');
  assert.deepEqual(
    reporter.reports.map(([error, context]) => [String(error), context]),
    [
      [
        'Error: The job tasks-sync failed on every retry: the tracker did not answer',
        { source: 'job', job: 'tasks-sync', state: 'given up' },
      ],
    ],
  );
});

test('a copy whose tasks were never pulled sends one sync at start, so a fresh install shows its plan', async () => {
  const { jobs } = await started(() => Promise.resolve(), true, '');
  assert.deepEqual(jobs.sent, ['tasks-sync']);
});

test('a copy that pulled its tasks before sends no sync at start and waits for the schedule', async () => {
  const { jobs } = await started(() => Promise.resolve(), true, '2026-12-17T09:00');
  assert.deepEqual(jobs.sent, []);
});

test('without a tracker nothing is sent at start, even when the tasks were never pulled', async () => {
  const { jobs } = await started(() => Promise.resolve(), false, '');
  assert.deepEqual(jobs.sent, []);
});

test('the schedule follows the workspace: a tracker gone stops it, a tracker set again sends it', async () => {
  const deps = makeDeps(() => Promise.resolve(), true, '2026-12-17T09:00');
  await startBackground(deps);
  await scheduleSync({ ...deps, tracker: null });
  await scheduleSync({ ...deps, tracker: 'Trackly' });
  assert.deepEqual(
    [deps.jobs.schedules, deps.jobs.dropped],
    [
      [
        ['tasks-sync', '*/15 * * * *'],
        ['tasks-sync', '*/15 * * * *'],
      ],
      ['tasks-sync'],
    ],
  );
});

test('the sync started over a copy follows each change of its workspace: a demo made sends it, deleted stops it', async () => {
  const { copy } = await openCopy();
  const { jobs, reporter } = makeDeps(() => Promise.resolve(), false, '');
  await startFollowing(copy, { jobs, reporter });
  const newcomer = makeNewcomer();
  await copy.welcome(newcomer);
  await copy.remove({ by: { email: newcomer.email }, name: copy.held()?.name ?? '' });
  assert.deepEqual(
    [jobs.schedules, jobs.dropped, copy.held()],
    [[['tasks-sync', '*/15 * * * *']], ['tasks-sync', 'tasks-sync'], null],
  );
});
