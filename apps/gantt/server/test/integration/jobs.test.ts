// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The background jobs' queues on a real PostgreSQL with our migrations: pg-boss starts without touching the schema, a
 * job that fails is tried again, one that fails on every retry reaches its ending with the reason, and a schedule is
 * kept in UTC.
 */
import assert from 'node:assert/strict';
import type { PgBoss } from 'pg-boss';
import { test } from 'vitest';
import { PgBossJobs, startQueues } from '../../src/infrastructure/database/jobs.ts';
import { KeptReports } from '../serving.ts';
import { withDatabase, withMigrated } from './databases.ts';

/** Retry once a second, three times (pg-boss's own default is two), and look for work twice a second. */
const QUICK = { limit: 3, delaySeconds: 1, maxDelaySeconds: 1, pollSeconds: 0.5 };

/** Run `body` over queues started on a migrated database, stopped afterwards. */
function withQueues(body: (jobs: PgBossJobs, boss: PgBoss, reporter: KeptReports) => Promise<void>): Promise<void> {
  return withMigrated(async (_db, url) => {
    const reporter = new KeptReports();
    const boss = await startQueues(url, null, reporter);
    try {
      await body(new PgBossJobs(boss, QUICK), boss, reporter);
    } finally {
      await boss.stop({ graceful: false });
    }
  });
}

/** A promise and the function that settles it. */
function waiting<T>(): { promise: Promise<T>; settle: (value: T) => void } {
  let settle: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

/** Work the sync with `run`, keep each reason it is given up for, and send it once. */
async function sentOnce(jobs: PgBossJobs, boss: PgBoss, run: () => Promise<void>): Promise<string[]> {
  const endings: string[] = [];
  await jobs.work('tasks-sync', run, (reason) => {
    endings.push(reason);
    return Promise.resolve();
  });
  await boss.send('tasks-sync');
  return endings;
}

test('a job that fails is tried again until it goes through, and is not given up on', async () => {
  await withQueues(async (jobs, boss) => {
    let tries = 0;
    const done = waiting<number>();
    const endings = await sentOnce(jobs, boss, () => {
      tries += 1;
      if (tries < 3) return Promise.reject(new Error(`try ${String(tries)} failed`));
      done.settle(tries);
      return Promise.resolve();
    });
    assert.deepEqual([await done.promise, endings], [3, []]);
  });
});

test('a job that fails on every retry is given up on with the last reason', async () => {
  await withQueues(async (jobs, boss) => {
    const ended = waiting<string>();
    let tries = 0;
    await jobs.work(
      'tasks-sync',
      () => {
        tries += 1;
        return Promise.reject(new Error(`the tracker did not answer, try ${String(tries)}`));
      },
      (reason) => {
        ended.settle(reason);
        return Promise.resolve();
      },
    );
    await boss.send('tasks-sync');
    assert.deepEqual([await ended.promise, tries], ['the tracker did not answer, try 4', 4]);
  });
});

test('a schedule is kept with its cron in UTC, and dropped again', async () => {
  await withQueues(async (jobs, boss) => {
    await jobs.work(
      'tasks-sync',
      () => Promise.resolve(),
      () => Promise.resolve(),
    );
    await jobs.every('tasks-sync', '*/15 * * * *');
    const kept = (await boss.getSchedules()).map((s) => [s.name, s.cron, s.timezone]);
    await jobs.never('tasks-sync');
    assert.deepEqual([kept, await boss.getSchedules()], [[['tasks-sync', '*/15 * * * *', 'UTC']], []]);
  });
});

test('the queues never start on a database whose queues migration is missing', async () => {
  await withDatabase(async (url) => {
    await assert.rejects(startQueues(url, null, new KeptReports()));
  });
});

test('an error of the queues themselves is reported', async () => {
  await withQueues(async (_jobs, boss, reporter) => {
    const lost = new Error('the queues lost their connection');
    boss.emit('error', lost);
    assert.deepEqual(reporter.reports, [[lost, { source: 'jobs' }]]);
  });
});
