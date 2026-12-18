// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Background work as queued jobs: the tracker's sync, sent on a schedule and once at start when the tasks were never
 * pulled, retried by the queue while it fails.
 */
import type { BackgroundJobs, ErrorReporter, JobName } from './ports.ts';

/** How often the tasks are pulled from the tracker: every fifteen minutes. */
const SYNC_EVERY = '*/15 * * * *';

/** The job that pulls the tasks from the tracker and builds the plan again. */
const SYNC: JobName = 'tasks-sync';

/** What background work needs: the queues, the plan, where failures go, and whether a tracker is set. */
export interface BackgroundDeps {
  readonly jobs: BackgroundJobs;
  readonly plans: { refresh(): Promise<unknown>; pulledAt(): Promise<string> };
  readonly reporter: ErrorReporter;
  readonly isTrackerSet: boolean;
}

/**
 * Take the sync's jobs from now on and, when a tracker is set, send one every fifteen minutes, and one at once when
 * the tasks were never pulled, so a fresh install shows its plan without anyone pressing «Refresh».
 */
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
  await scheduleSync({ jobs, plans, isTrackerSet });
}

/**
 * Send the sync every fifteen minutes, and once now when the tasks were never pulled, while a tracker is set; send
 * none by itself while none is.
 *
 * @remarks
 * Asked again whenever the workspace changes (a demo made, a workspace deleted), so the schedule follows it.
 */
export async function scheduleSync({
  jobs,
  plans,
  isTrackerSet,
}: Pick<BackgroundDeps, 'jobs' | 'plans' | 'isTrackerSet'>): Promise<void> {
  if (!isTrackerSet) {
    await jobs.never(SYNC);
    return;
  }
  await jobs.every(SYNC, SYNC_EVERY);
  if ((await plans.pulledAt()) === '') await jobs.now(SYNC);
}
