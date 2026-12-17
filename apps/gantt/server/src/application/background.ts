// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Background work as queued jobs: the tracker's sync, sent on a schedule, retried by the queue while it fails.
 */
import type { BackgroundJobs, ErrorReporter, JobName } from './ports.ts';

/** How often the tasks are pulled from the tracker: every fifteen minutes. */
const SYNC_EVERY = '*/15 * * * *';

/** The job that pulls the tasks from the tracker and builds the plan again. */
const SYNC: JobName = 'tasks-sync';

/** What background work needs: the queues, the plan, where failures go, and whether a tracker is set. */
export interface BackgroundDeps {
  readonly jobs: BackgroundJobs;
  readonly plans: { refresh(): Promise<unknown> };
  readonly reporter: ErrorReporter;
  readonly isTrackerSet: boolean;
}

/** Take the sync's jobs from now on and, when a tracker is set, send one every fifteen minutes. */
export async function startBackground({ jobs, plans, reporter, isTrackerSet }: BackgroundDeps): Promise<void> {
  const context = { source: 'job', job: SYNC };
  const sync = async (): Promise<void> => {
    try {
      await plans.refresh();
    } catch (error: unknown) {
      reporter.report(error, context);
      throw error;
    }
  };
  const gaveUp = (reason: string): Promise<void> => {
    reporter.report(new Error(`The job ${SYNC} failed on every retry: ${reason}`), { ...context, state: 'given up' });
    return Promise.resolve();
  };
  await jobs.work(SYNC, sync, gaveUp);
  await (isTrackerSet ? jobs.every(SYNC, SYNC_EVERY) : jobs.never(SYNC));
}
