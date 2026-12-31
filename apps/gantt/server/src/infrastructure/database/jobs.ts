// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The background jobs' queues in the app's own PostgreSQL, through pg-boss: one queue a job, and beside it the queue of
 * the jobs given up on.
 *
 * @remarks
 * pg-boss keeps its tables in `public` and starts with `migrate: false`: they come from our migration, so a pg-boss
 * release that needs another schema version refuses to start until that migration is written.
 */
import { PgBoss } from 'pg-boss';
import { z } from 'zod';
import type { BackgroundJobs, ErrorReporter, JobName } from '../../application/ports.ts';
import { databaseAt } from './connection.ts';

/** How a queue tries a failed job again, and how often its worker looks for work. */
export interface QueuePolicy {
  /** Retries after the first try; the job is given up on when they are spent. */
  readonly limit: number;
  /** The first wait before a retry, doubled (with some jitter) for each one after it. */
  readonly delaySeconds: number;
  /** The longest wait between two tries. */
  readonly maxDelaySeconds: number;
  /** How often an idle worker asks for a job. */
  readonly pollSeconds: number;
  /** How often it asks for a job given up on, which is only reported. */
  readonly endedPollSeconds: number;
}

/**
 * Five retries, a minute after the first failure and at most an hour apart; idle workers ask every five seconds, and
 * every five minutes for the jobs given up on.
 */
const QUEUE_POLICY: QueuePolicy = {
  ...{ limit: 5, delaySeconds: 60, maxDelaySeconds: 3600 },
  ...{ pollSeconds: 5, endedPollSeconds: 300 },
};

/**
 * How often pg-boss looks after its queues.
 *
 * @remarks
 * Its own defaults, from five seconds to a minute, read a hosted database day and night for work Vikha never gives it:
 * one job is sent every fifteen minutes, and no job waits for another (`flow`). Nor is a server written into its list
 * of those that run (`registerInstance`), which nobody reads: a hosted one starts and ends many times a day.
 */
const UPKEEP = {
  registerInstance: false,
  ...{ flowIntervalSeconds: 3600, queueCacheIntervalSeconds: 600 },
  ...{ superviseIntervalSeconds: 300, monitorIntervalSeconds: 300 },
};

/** An output that says why: the message of the error a run failed with. */
const SAID = z.object({ message: z.string() });

/** An output pg-boss wrote itself, as for a job past its time: `{ value: { message: 'job timed out' } }`. */
const WRAPPED = z.object({ value: SAID });

/**
 * The reason a failed job's output holds: its error's message, the message pg-boss wrapped, or else the output as
 * JSON.
 */
export function reasonOf(output: object | null): string {
  const said = SAID.safeParse(output);
  if (said.success) return said.data.message;
  const wrapped = WRAPPED.safeParse(output);
  return wrapped.success ? wrapped.data.value.message : JSON.stringify(output);
}

/** Background jobs on pg-boss's queues. */
export class PgBossJobs implements BackgroundJobs {
  readonly #boss: PgBoss;
  readonly #policy: QueuePolicy;

  /** Jobs on this started pg-boss, under this policy. */
  constructor(boss: PgBoss, policy: QueuePolicy = QUEUE_POLICY) {
    this.#boss = boss;
    this.#policy = policy;
  }

  /** Make the job's queue and its queue of jobs given up on, and work both. */
  async work(name: JobName, run: () => Promise<void>, gaveUp: (reason: string) => Promise<void>): Promise<void> {
    const ended = `${name}.given-up`;
    const { limit, delaySeconds, maxDelaySeconds, pollSeconds, endedPollSeconds } = this.#policy;
    const retries = { retryLimit: limit, retryDelay: delaySeconds, retryBackoff: true, retryDelayMax: maxDelaySeconds };
    await this.#boss.createQueue(ended);
    await this.#boss.createQueue(name, { ...retries, deadLetter: ended });
    await this.#boss.updateQueue(name, { ...retries, deadLetter: ended });
    await this.#boss.work(name, { pollingIntervalSeconds: pollSeconds }, async () => {
      await run();
    });
    await this.#boss.work(ended, { pollingIntervalSeconds: endedPollSeconds, includeMetadata: true }, async (jobs) => {
      for (const job of jobs) await gaveUp(reasonOf(job.sourceOutput));
    });
  }

  /** Have pg-boss send the job each time the cron comes round, in UTC. */
  every(name: JobName, cron: string): Promise<void> {
    return this.#boss.schedule(name, cron);
  }

  /** Drop the job's schedule, if pg-boss keeps one. */
  never(name: JobName): Promise<void> {
    return this.#boss.unschedule(name);
  }

  /** Send one job to the queue now. */
  async now(name: JobName): Promise<void> {
    await this.#boss.send(name);
  }
}

/**
 * Start pg-boss on the database at this URL, never changing its schema; its own errors go to the reporter, and one that
 * does not start keeps no connection.
 *
 * @throws The pg-boss error when its schema is missing or older than this release needs.
 */
export async function startQueues(url: string, password: string | null, reporter: ErrorReporter): Promise<PgBoss> {
  const connectionString = databaseAt(url, password);
  const boss = new PgBoss({ connectionString, schema: 'public', migrate: false, max: 2, ...UPKEEP });
  boss.on('error', (error) => {
    reporter.report(error, { source: 'jobs' });
  });
  try {
    return await boss.start();
  } catch (error: unknown) {
    await boss.stop();
    throw error;
  }
}

/**
 * The queues of a copy: started when its first job is to be worked, once, and stopped with the server.
 *
 * @remarks
 * Those still starting when the server stops are stopped once they started, else they would keep their connections and
 * ask the database for work with nobody left to stop them.
 */
export class Queues {
  readonly #start: () => Promise<PgBoss>;
  #starting: Promise<PgBoss> | null = null;

  /** Queues this starts, as `startQueues` does. */
  constructor(start: () => Promise<PgBoss>) {
    this.#start = start;
  }

  /** The jobs on the queues, started now unless they were; those that did not start are started again when asked. */
  readonly jobs = async (): Promise<BackgroundJobs> => {
    this.#starting ??= this.#start();
    try {
      return new PgBossJobs(await this.#starting);
    } catch (error: unknown) {
      this.#starting = null;
      throw error;
    }
  };

  /** Stop the queues once the job under way ends; nothing when they were never started or did not start. */
  async stop(): Promise<void> {
    const [started] = await Promise.allSettled([this.#starting]);
    if (started.status === 'fulfilled') await started.value?.stop();
  }
}
