// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace's task source: an invented tracker that answers with the studio's work as it stands today, from
 * its first project to six months ahead, and ranks the projects under way.
 *
 * @remarks
 * A connector like any other behind `TaskSource` and `Priorities`; its pull reads nothing, so «Refresh» works in the
 * demo. Each read lays the studio's one timeline out again for the day it is read on (`work.ts`), so the demo's
 * today is always the real one. A person is named by their id, so the chart shows the team's own names
 * (`domain/people.ts`).
 */
import type { Priorities, PullState, TaskSource } from '../../application/ports.ts';
import type { SourcedTask } from '../../domain/tasks.ts';
import { ranksOn, workOn } from './work.ts';

/** The clock the tracker reads: today in the team's zone, and the minute it is read at. */
interface TrackerClock {
  /** Today, `2026-12-18`. */
  readonly today: () => string;
  /** Now, to the minute: `2026-12-18T09:30`. */
  readonly minute: () => string;
}

/** The invented tracker of the demo studio. */
export class DemoTracker implements TaskSource, Priorities {
  readonly #clock: TrackerClock;
  /** The studio's one invented page. */
  readonly address = 'demo';

  /** The tracker read by this clock. */
  constructor(clock: TrackerClock) {
    this.#clock = clock;
  }

  /** Nothing to fetch: the tasks are invented. */
  pull(): Promise<void> {
    return Promise.resolve();
  }

  /** Every task, as it stands today. */
  tasks(): Promise<SourcedTask[]> {
    return Promise.resolve(workOn(this.#clock.today()));
  }

  /** Now: it is read whenever it is asked. */
  pulledAt(): Promise<string> {
    return Promise.resolve(this.#clock.minute());
  }

  /** None: invented tasks never go stale. */
  pullState(): Promise<PullState | null> {
    return Promise.resolve(null);
  }

  /** The projects under way and ahead, the latest started first. */
  read(): Promise<Record<string, number>> {
    return Promise.resolve(ranksOn(this.#clock.today()));
  }
}
