// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan a server drew stays of the last pull of any server (#235): it is drawn anew when another server pulled since,
 * and only then.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PlanService } from '../../src/application/refresh.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import { makeKeptWorkspace, openCopy } from '../copying.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { makePlanSources } from '../moneyServices.ts';
import { MemoryPayments, sourcedTasks } from '../support.ts';

/** A tracker several servers pull: the number of the last pull and when it was, and how often its tasks were read. */
class PulledElsewhere {
  pull = 1;
  asOf = '2026-12-03T19:40';
  tasks: readonly SourcedTask[] = sourcedTasks();
  reads = 0;
  /** What another server does while the tasks are read; nothing unless a test says. */
  meanwhile: () => void = () => undefined;

  /** Another server's pull that left the first of the tasks alone. */
  readonly pullOne = (): void => {
    this.pull += 1;
    this.tasks = sourcedTasks().slice(0, 1);
  };

  /** The plan of a server over it. */
  plans(): PlanService {
    const sources = makePlanSources(new MemoryPayments());
    const read = (): Promise<SourcedTask[]> => {
      this.reads += 1;
      const tasks = [...this.tasks];
      this.meanwhile();
      return Promise.resolve(tasks);
    };
    const said = {
      pulledAt: () => Promise.resolve(this.asOf),
      pullState: () => Promise.resolve({ source: 'Board', failure: null }),
    };
    const tasks = { ...sources.tasks, ...said, tasks: read, standing: () => Promise.resolve(this.pull) };
    return new PlanService({ ...sources, tasks });
  }
}

test("another server's pull is on the plan at the next read, and the tasks are read again for it alone", async () => {
  const tracker = new PulledElsewhere();
  const plans = tracker.plans();
  const before = (await plans.last()).plan.items.length;
  await plans.last();
  const readsBefore = tracker.reads;
  tracker.pullOne();
  const after = (await plans.last()).plan.items.length;
  await plans.last();
  assert.deepEqual([before > 1, readsBefore, after, tracker.reads], [true, 1, 1, 2]);
});

test("the tasks a change is made of are of another server's pull too", async () => {
  const tracker = new PulledElsewhere();
  const plans = tracker.plans();
  await plans.ground();
  tracker.pullOne();
  assert.deepEqual([(await plans.ground()).items?.length, tracker.reads], [1, 2]);
});

test('a pull kept while the tasks were being read is drawn at the next read', async () => {
  const tracker = new PulledElsewhere();
  const plans = tracker.plans();
  tracker.meanwhile = () => {
    tracker.meanwhile = () => undefined;
    tracker.pullOne();
  };
  await plans.last();
  assert.equal((await plans.last()).plan.items.length, 1);
});

test('a pull elsewhere that changed nothing moves the time of the plan, and nothing is drawn for it', async () => {
  const tracker = new PulledElsewhere();
  const plans = tracker.plans();
  await plans.last();
  tracker.asOf = '2026-12-03T19:55';
  assert.deepEqual([(await plans.last()).plan.asOf, tracker.reads], ['2026-12-03T19:55', 1]);
});

test('a number that cannot be asked fails the read, the plan drawn before is not shown in its place', async () => {
  const sources = makePlanSources(new MemoryPayments());
  const answers = [Promise.resolve(1), Promise.reject(new Error('the database is away'))];
  const standing = (): Promise<number> => answers.shift() ?? Promise.resolve(1);
  const plans = new PlanService({ ...sources, tasks: { ...sources.tasks, standing } });
  await plans.last();
  await assert.rejects(plans.last(), /^Error: the database is away$/u);
});

test('a change told of by another server makes the next read ask again about the tasks', async () => {
  const store = new MemoryWorkspaces(makeKeptWorkspace());
  const { copy } = await openCopy(store);
  const doubted = { times: 0 };
  copy.parts().plans.doubt = () => {
    doubted.times += 1;
  };
  store.feed.tell('workspace-1');
  assert.equal(doubted.times, 1);
});
