// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Background work: the tracker's sync is a queued job sent every fifteen minutes, and once at start when the tasks
 * were never pulled; a run that fails
 * is reported and handed back to the queue to retry, and a job given up on after every retry is reported once more.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { startFollowing } from '../../src/application/background.ts';
import type { BackgroundJobs, JobName } from '../../src/application/ports.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { KeptReports } from '../serving.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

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

/** A copy whose demo has a tracker, its example brought up to today, its sync started over held jobs; its tasks were last pulled then ('' never). */
async function started(pulled = '2026-12-17T09:00') {
  const { copy } = await openCopy();
  await copy.welcome(makeNewcomer());
  const { plans } = copy.parts();
  await plans.refresh();
  vi.spyOn(plans, 'pulledAt').mockResolvedValue(pulled);
  const refreshing = vi.spyOn(plans, 'refresh');
  const { held, reporter, jobs } = makeStarting();
  await startFollowing(copy, { jobs, reporter });
  return { held, reporter, refreshing };
}

/** Work over a copy, its queues held, and how often they were started: they fail to start while told to. */
function makeStarting() {
  const [held, reporter] = [new HeldJobs(), new KeptReports()];
  const starts = { times: 0, isFailing: false };
  const jobs = (): Promise<BackgroundJobs> => {
    starts.times += 1;
    return starts.isFailing ? Promise.reject(new Error('the base is away')) : Promise.resolve(held);
  };
  return { held, reporter, starts, jobs };
}

test('the tracker sync is sent every fifteen minutes, and its run pulls the tasks again', async () => {
  const { held, reporter, refreshing } = await started();
  await held.run('tasks-sync');
  assert.deepEqual(
    [held.schedules, held.dropped, refreshing.mock.calls.length, reporter.reports],
    [[['tasks-sync', '*/15 * * * *']], [], 1, []],
  );
});

test('a sync that fails is reported and fails its job, so the queue retries it', async () => {
  const down = new Error('the tracker did not answer');
  const { held, reporter, refreshing } = await started();
  refreshing.mockRejectedValue(down);
  await assert.rejects(held.run('tasks-sync'), down);
  assert.deepEqual(reporter.reports, [[down, { source: 'job', job: 'tasks-sync' }]]);
});

test('a sync given up on after every retry is reported with the last reason', async () => {
  const { held, reporter } = await started();
  await held.giveUp('tasks-sync', 'the tracker did not answer');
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
  const { held } = await started('');
  assert.deepEqual(held.sent, ['tasks-sync']);
});

test('a copy that pulled its tasks before sends no sync at start and waits for the schedule', async () => {
  const { held } = await started();
  assert.deepEqual(held.sent, []);
});

test('a tracker gone while the queues start leaves no schedule behind', async () => {
  const { copy } = await openCopy();
  const newcomer = makeNewcomer();
  await copy.welcome(newcomer);
  const { held, reporter } = makeStarting();
  const queues = Promise.withResolvers<BackgroundJobs>();
  const starting = startFollowing(copy, { jobs: () => queues.promise, reporter });
  const leaving = copy.remove({ by: { email: newcomer.email }, name: copy.held()?.name ?? '' });
  await vi.waitUntil(() => copy.held() === null);
  queues.resolve(held);
  await Promise.all([starting, leaving]);
  assert.deepEqual([held.schedules.length, held.dropped], [1, ['tasks-sync']]);
});

test('the sync started over a copy follows each change of its workspace: a demo made sends it, deleted stops it', async () => {
  const { copy } = await openCopy();
  const { held, starts, ...deps } = makeStarting();
  await startFollowing(copy, deps);
  const newcomer = makeNewcomer();
  await copy.welcome(newcomer);
  await copy.remove({ by: { email: newcomer.email }, name: copy.held()?.name ?? '' });
  await copy.welcome(newcomer);
  assert.deepEqual([held.schedules.length, held.dropped, starts.times], [2, ['tasks-sync'], 1]);
});

test('the queues of a copy with no tracker are never started, whatever changes in its workspace', async () => {
  const { tracker } = makeWorkspaceSettings();
  const settings = makeWorkspaceSettings({ tracker: { ...tracker, site: '' } });
  const { copy } = await openCopy(new MemoryWorkspaces(makeKeptWorkspace({ settings })));
  const { held, starts, ...deps } = makeStarting();
  await startFollowing(copy, deps);
  await copy.edit((kept) => ({ ...kept, name: 'Lumen Works' }), { by: makeEmail(), comment: '', summary: 'Renamed' });
  assert.deepEqual([starts.times, held.runs.size, held.dropped], [0, 0, []]);
});

test('queues that do not start are reported, the change of the workspace is kept, and its next change starts them', async () => {
  const { copy } = await openCopy();
  const { held, starts, ...deps } = makeStarting();
  await startFollowing(copy, deps);
  starts.isFailing = true;
  await copy.welcome(makeNewcomer());
  const reported = deps.reporter.reports.map(([error, context]) => [String(error), context]);
  starts.isFailing = false;
  await copy.edit((kept) => ({ ...kept, name: 'Lumen Works' }), { by: makeEmail(), comment: '', summary: 'Renamed' });
  assert.deepEqual(
    [reported, copy.held()?.name, held.schedules.length],
    [[['Error: the base is away', { source: 'job', job: 'tasks-sync', state: 'not scheduled' }]], 'Lumen Works', 1],
  );
});

test('queues that work and are not given the schedule are given it at the next change, and work once', async () => {
  const { copy } = await openCopy();
  const { held, starts, ...deps } = makeStarting();
  const working = vi.spyOn(held, 'work');
  vi.spyOn(held, 'every').mockRejectedValueOnce(new Error('the connection is gone'));
  await startFollowing(copy, deps);
  await copy.welcome(makeNewcomer());
  const before = held.schedules.length;
  await copy.edit((kept) => ({ ...kept, name: 'Lumen Works' }), { by: makeEmail(), comment: '', summary: 'Renamed' });
  assert.deepEqual([before, held.schedules.length, working.mock.calls.length, starts.times], [0, 1, 1, 1]);
});

test('queues that start and do not take the job are asked again at the next change, and are given the schedule then', async () => {
  const { copy } = await openCopy();
  const { held, starts, ...deps } = makeStarting();
  vi.spyOn(held, 'work').mockRejectedValueOnce(new Error('the connection is gone'));
  await startFollowing(copy, deps);
  await copy.welcome(makeNewcomer());
  const before = [held.runs.size, held.schedules.length];
  await copy.edit((kept) => ({ ...kept, name: 'Lumen Works' }), { by: makeEmail(), comment: '', summary: 'Renamed' });
  assert.deepEqual([before, held.runs.size, held.schedules.length, starts.times], [[0, 0], 1, 1, 2]);
});

test('a job pulls what the workspace is read for by now, though its server heard nothing of the change', async () => {
  const store = new MemoryWorkspaces(makeKeptWorkspace());
  const [{ copy }, other] = [await openCopy(store), await openCopy(store)];
  const { held, jobs, reporter } = makeStarting();
  await startFollowing(other.copy, { jobs, reporter });
  store.isTelling = false;
  await copy.edit((held) => ({ ...held, name: 'Lumen Works' }), { by: makeEmail(), comment: '', summary: 'Renamed' });
  other.moment.at += 5;
  await assert.rejects(held.run('tasks-sync'), { message: 'No tracker account' });
  assert.equal(other.copy.held()?.name, 'Lumen Works');
});
