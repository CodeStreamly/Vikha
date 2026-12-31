// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Background work as queued jobs: the tracker's sync, sent on a schedule and once at start when the tasks were never
 * pulled, retried by the queue while it fails.
 */
import { Serial } from '@vikha/domain';
import { following } from './following.ts';
import type { BackgroundJobs, ErrorReporter, JobName } from './ports.ts';
import type { CopyWorkspace } from './workspace.ts';

/** How often the tasks are pulled from the tracker: every fifteen minutes. */
const SYNC_EVERY = '*/15 * * * *';

/** The job that pulls the tasks from the tracker and builds the plan again. */
const SYNC: JobName = 'tasks-sync';

/** What background work needs: the queues, the plan, where failures go, and the tracker set (null: none). */
interface BackgroundDeps {
  readonly jobs: BackgroundJobs;
  readonly plans: { refresh(): Promise<unknown>; pulledAt(): Promise<string> };
  readonly reporter: ErrorReporter;
  readonly tracker: string | null;
}

/** Take the sync's jobs from now on; what fails is reported, and once more when the queue gave the job up. */
async function takeSync({ jobs, plans, reporter }: Omit<BackgroundDeps, 'tracker'>): Promise<void> {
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
}

/**
 * Send the sync every fifteen minutes, and once now when the tasks were never pulled, so a fresh install shows its plan
 * without anyone pressing «Refresh», while a tracker is set; send none by itself while none is.
 */
async function scheduleSync({
  jobs,
  plans,
  tracker,
}: Pick<BackgroundDeps, 'jobs' | 'plans' | 'tracker'>): Promise<void> {
  if (tracker === null) {
    await jobs.never(SYNC);
    return;
  }
  await jobs.every(SYNC, SYNC_EVERY);
  if ((await plans.pulledAt()) === '') await jobs.now(SYNC);
}

/** What the sync over a workspace needs: its queues, started when first asked for, and where failures go. */
interface FollowingDeps {
  readonly jobs: () => Promise<BackgroundJobs>;
  readonly reporter: ErrorReporter;
}

/**
 * Take the sync's jobs over the workspace's tracker from now on, and schedule the sync again each time the workspace
 * changes (a demo made, a workspace deleted), so the schedule follows it.
 *
 * @remarks
 * The queues are asked for only once a tracker is set: they ask the database for work every few seconds, day and night,
 * and without a tracker there is none. A change of the workspace is kept though they do not start, or are not given the
 * schedule; why is reported, and its next change tries again what failed: the jobs are taken once, since the queue adds
 * one more worker each time it is asked. The workspace is watched before the queues start, one change after another, so
 * a tracker gone while they start leaves no schedule behind.
 *
 * @throws what the queues fail to start with, when a tracker is set already.
 */
export async function startFollowing(workspace: CopyWorkspace, { jobs, reporter }: FollowingDeps): Promise<void> {
  const [plans, line] = [following(workspace), new Serial()];
  let working: BackgroundJobs | null = null;
  const follow = async (): Promise<void> => {
    const { tracker } = workspace.parts();
    if (working === null) {
      if (tracker === null) return;
      const started = await jobs();
      await takeSync({ jobs: started, plans, reporter });
      working = started;
    }
    await scheduleSync({ jobs: working, plans, tracker });
  };
  workspace.watch(async () => {
    try {
      await line.run(follow);
    } catch (error: unknown) {
      reporter.report(error, { source: 'job', job: SYNC, state: 'not scheduled' });
    }
  });
  await line.run(follow);
}
