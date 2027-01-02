// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A tracker read by hand, and the plan drawn from it, for the tests of what a pull tells an open page. */
import type { PullFailure } from '@vikha/domain';
import type { PullState, TaskSource } from '../src/application/ports.ts';
import { PlanService } from '../src/application/refresh.ts';
import type { SourcedTask } from '../src/domain/tasks.ts';
import type { MemoryFeed } from './changing.ts';
import { makeMember } from './factories.ts';
import { CLOCK, MemoryPayments, sourcedTasks } from './support.ts';

/** A tracker of the fixtures' tasks, each pull of it made at `minute` and leaving the tasks and the failure set here. */
export class FakeTracker implements TaskSource {
  /** The minute the next pull is made at. */
  minute = '2026-12-03T14:05';
  /** What the next pull finds. */
  found: SourcedTask[] = sourcedTasks();
  /** How the last pull went, as the tracker keeps it. */
  failure: PullFailure | null = null;
  #readAt = '';

  /** Read what is found now. */
  pull(): Promise<void> {
    this.#readAt = this.minute;
    return Promise.resolve();
  }

  /** The tasks found. */
  tasks(): Promise<SourcedTask[]> {
    return Promise.resolve(this.found);
  }

  /** The minute of the last pull. */
  pulledAt(): Promise<string> {
    return Promise.resolve(this.#readAt);
  }

  /** How the last pull went. */
  pullState(): Promise<PullState> {
    return Promise.resolve({ source: 'Tracker', failure: this.failure });
  }
}

/** The plan drawn from this tracker, each pull of it told on the feed to whoever follows the workspace. */
export function planRead(tracker: TaskSource, feed: MemoryFeed): PlanService {
  const team = { timezone: 'UTC', members: [makeMember()] };
  const tell = (): Promise<void> => {
    feed.tell('workspace-1');
    return Promise.resolve();
  };
  const sources = { tasks: tracker, team: { read: () => Promise.resolve(team) }, payments: new MemoryPayments() };
  return new PlanService({ ...sources, clock: CLOCK, tell, reporter: { report: () => undefined } });
}
