// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Background work: the tracker's sync is a queued job sent every fifteen minutes; a run that fails
 * is reported and handed back to the queue to retry, and a job given up on after every retry is reported once more.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { startBackground, type BackgroundDeps } from '../../src/application/background.ts';
import type { BackgroundJobs, JobName } from '../../src/application/ports.ts';
import { KeptReports } from '../serving.ts';

/** A queue that keeps each worker and schedule it is given, to run them by hand. */
class HeldJobs implements BackgroundJobs {
  readonly runs = new Map<JobName, () => Promise<void>>();
  readonly endings = new Map<JobName, (reason: string) => Promise<void>>();
  readonly schedules: [JobName, string][] = [];
  readonly dropped: JobName[] = [];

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
    this.dropped.push(name);
    return Promise.resolve();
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

/** What background work needs, over held jobs and kept reports. */
function makeDeps(refresh: () => Promise<unknown>, isTrackerSet: boolean): BackgroundDeps & Held {
  return { jobs: new HeldJobs(), plans: { refresh }, reporter: new KeptReports(), isTrackerSet };
}

/** The held jobs and the kept reports a test reads back. */
interface Held {
  readonly jobs: HeldJobs;
  readonly reporter: KeptReports;
}

/** Background work started over held jobs, a plan whose refresh answers as `refresh` says, and a tracker or none. */
async function started(refresh: () => Promise<unknown>, isTrackerSet = true): Promise<Held> {
  const deps = makeDeps(refresh, isTrackerSet);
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
