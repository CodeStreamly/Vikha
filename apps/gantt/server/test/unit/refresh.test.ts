// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Building the plan: what a failing source costs, payments attached from the database, and one build at a time, with
 * a fake for every port.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import type { PaymentsStore, TaskSource } from '../../src/application/ports.ts';
import type { PlanSources } from '../../src/application/planSources.ts';
import { messageOf, PlanService } from '../../src/application/refresh.ts';
import { PrioritiesUnreadError } from '../../src/domain/pullFailure.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import type { Team } from '../../src/domain/team.ts';
import { makeCalendar, makeCalendarSources } from '../calendars.ts';
import { makeLogEntry, makeMember, makeTimeOff } from '../factories.ts';
import { makeRanking } from '../memoryRanking.ts';
import { MemoryTasks } from '../memoryTasks.ts';
import { KeptReports } from '../serving.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeOwnTask } from '../ownTasks.ts';
import { MemoryProjects } from '../projects.ts';
import { CLOCK, importedDoc, loadedPayments, MemoryPayments, sourcedTasks } from '../support.ts';
import { BY_ITSELF } from '../../src/application/author.ts';

/** A team of one. */
const TEAM: Team = {
  timezone: 'Europe/Kyiv',
  members: [makeMember()],
};

/** A task source that counts its pulls, or fails them. */
class FakeTasks implements TaskSource {
  pulls = 0;
  readonly #tasks: SourcedTask[];
  readonly #fail: boolean;

  /** A source holding these tasks. */
  constructor(tasks: SourcedTask[], fail = false) {
    this.#tasks = tasks;
    this.#fail = fail;
  }

  /** A pull, or the error of the source down. */
  pull(): Promise<void> {
    if (this.#fail) return Promise.reject(new Error('source down'));
    this.pulls += 1;
    return Promise.resolve();
  }

  /** The tasks. */
  tasks(): Promise<SourcedTask[]> {
    return Promise.resolve(this.#tasks);
  }

  /** When it was pulled. */
  pulledAt(): Promise<string> {
    return Promise.resolve('2026-12-03T19:40');
  }

  /** Nothing said of its pulls. */
  pullState(): Promise<null> {
    return Promise.resolve(null);
  }
}

/** A source that fails. */
function down(): Promise<never> {
  return Promise.reject(new Error('down'));
}

/** The sources of a plan: these tasks, the team of one, these payments (none by default), the clock. */
function planSources(tasks: TaskSource, payments: PaymentsStore = new MemoryPayments()): PlanSources {
  const kept = { payments, reporter: new KeptReports() };
  return { tasks, team: { read: () => Promise.resolve(TEAM) }, clock: CLOCK, ...kept };
}

test('the last plan is built from the cache without pulling', async () => {
  const source = new FakeTasks(sourcedTasks());
  const built = await new PlanService(planSources(source)).last();
  assert.deepEqual([source.pulls, built.plan.asOf], [0, '2026-12-03T19:40']);
  assert.ok(built.notes.includes('Payments: none imported yet; the chart shows no payments'));
});

test('a refresh pulls and reads the priorities', async () => {
  const source = new FakeTasks(sourcedTasks());
  const priorities = makeRanking(() => Promise.resolve({ 'Acme — Website': 9 }), new KeptReports());
  const built = await new PlanService({ ...planSources(source), priorities }).refresh();
  assert.deepEqual([source.pulls, built.plan.projects[0]?.priority], [1, 9]);
});

test('refreshes asked for at once are one pull, and one asked for once it began is the next', async () => {
  const source = new FakeTasks(sourcedTasks());
  const plans = new PlanService(planSources(source));
  const built = await Promise.all([plans.refresh(), plans.refresh(), plans.refresh()]);
  const atOnce = source.pulls;
  await plans.refresh();
  assert.deepEqual([atOnce, new Set(built).size, source.pulls], [1, 1, 2]);
});

test('a refresh tells whoever follows once the plan is built; a read, and a refresh that failed, tell nobody', async () => {
  const told: string[] = [];
  const made = (source: FakeTasks): PlanService =>
    new PlanService({
      ...planSources(source),
      tell: () => (told.push(`after ${String(source.pulls)}`), Promise.resolve()),
    });
  const service = made(new FakeTasks(sourcedTasks()));
  await service.last();
  const before = [...told];
  await service.refresh();
  await assert.rejects(made(new FakeTasks(sourcedTasks(), true)).refresh(), /source down/);
  assert.deepEqual([before, told], [[], ['after 1']]);
});

test('Jira failing is an error', async () => {
  const service = new PlanService(planSources(new FakeTasks(sourcedTasks(), true)));
  await assert.rejects(service.refresh(), /source down/);
});

test('other sources failing cost only themselves', async () => {
  const reporter = new KeptReports();
  const sources = {
    ...planSources(new FakeTasks(sourcedTasks())),
    priorities: makeRanking(down, reporter),
    calendar: makeCalendarSources({ ...makeCalendar(), events: down }),
  };
  const built = await new PlanService(sources).refresh();
  assert.deepEqual(built.plan.items.map((item) => item.key).sort(), ['AC-1', 'AC-2', 'AC-3', 'AC-4', 'AC-5']);
  assert.deepEqual(
    [
      built.notes.includes('Priorities not read: their page could not be read'),
      built.notes.includes('Time off calendar not read: down'),
    ],
    [true, true],
  );
});

test('why the priorities were not read is said by its kind; what their page answered goes to the error report alone', async () => {
  const reporter = new KeptReports();
  const cause = new Error('Kim is locked out of acme.example');
  const unread = new PrioritiesUnreadError('access', { cause });
  const service = new PlanService({
    ...planSources(new FakeTasks(sourcedTasks())),
    priorities: makeRanking(() => Promise.reject(unread), reporter),
  });
  const [note] = (await service.refresh()).notes;
  assert.equal(note, 'Priorities not read: the tracker account may not read their page');
  assert.deepEqual(reporter.reports, [[unread, { action: 'read the priorities' }]]);
});

test('a calendar that answers is read once and leaves no note', async () => {
  const sources = planSources(new FakeTasks(sourcedTasks()));
  let reads = 0;
  const events = () => ((reads += 1), Promise.resolve([makeTimeOff()]));
  const calendar = makeCalendarSources({ ...makeCalendar(), events });
  const read = await new PlanService({ ...sources, calendar }).refresh();
  const { notes } = await new PlanService(sources).refresh();
  assert.deepEqual([reads, read.notes], [1, notes]);
});

test('payments are attached as of the import', async () => {
  const built = await new PlanService(planSources(new FakeTasks(sourcedTasks()), await loadedPayments())).last();
  assert.equal(built.plan.paymentsAsOf, '2026-12-01T10:00');
  assert.equal(built.plan.finance?.reporting, 'USD');
  assert.ok(built.notes.includes('Payments: PL-3: no project of the plan for «Unknown»; listed as not on the chart'));
  assert.deepEqual(
    built.plan.unplaced?.map((u) => u.id),
    ['PL-3'],
  );
});

test('a change of a payment of nothing, not shown, leaves the payments as of the last one shown or listed', async () => {
  const store = await loadedPayments();
  const service = new PlanService(planSources(new FakeTasks(sourcedTasks()), store));
  const changedOn = async (id: string, at: string, minor?: number): Promise<string | undefined> => {
    const held = await store.get(id);
    assert.ok(held !== null);
    const amount = minor === undefined ? held.amount : { ...held.amount, minor };
    store.stored.set(id, { ...held, amount, log: [makeLogEntry('receipt.add', { at })] });
    return (await service.last()).plan.paymentsAsOf;
  };
  assert.deepEqual(
    [await changedOn('PL-1', '2026-12-04T10:00', 0), await changedOn('PL-3', '2026-12-02T10:00')],
    ['2026-12-01T10:00', '2026-12-02T10:00'],
  );
});

test('a saved receipt reaches the last plan without a pull, and the notes are not doubled', async () => {
  const store = await loadedPayments();
  const source = new FakeTasks(sourcedTasks());
  const service = new PlanService(planSources(source, store));
  await service.last();
  const entry = makeLogEntry('receipt.delete', { at: '2026-12-03T20:10', summary: 'Removed', comment: 'no' });
  await store.keepReceipts({ id: 'PL-5', seen: 0 }, [], entry);
  await service.reloadPayments();
  const { plan, notes } = await service.last();
  assert.deepEqual([source.pulls, plan.paymentsAsOf], [0, '2026-12-03T20:10']);
  assert.deepEqual(plan.payments?.find((p) => p.id === 'PL-5')?.received, []);
  assert.equal(notes.filter((note) => note.startsWith('Payments: ')).length, 2);
});

test('reloading the payments keeps what the other sources noted', async () => {
  const sources = planSources(new FakeTasks(sourcedTasks()), await loadedPayments());
  const service = new PlanService({ ...sources, priorities: makeRanking(down, new KeptReports()) });
  await service.refresh();
  await service.reloadPayments();
  const { notes } = await service.last();
  assert.deepEqual(
    notes.filter((note) => !note.startsWith('Payments: ')),
    ['Priorities not read: their page could not be read'],
  );
});

test('reloading before any build waits for the first', async () => {
  const service = new PlanService(planSources(new FakeTasks(sourcedTasks()), await loadedPayments()));
  await service.reloadPayments();
  assert.equal((await service.last()).plan.paymentsAsOf, '2026-12-01T10:00');
});

test('payments changed elsewhere show on the next read', async () => {
  const store = new MemoryPayments();
  const service = new PlanService(planSources(new FakeTasks(sourcedTasks()), store));
  assert.equal((await service.last()).plan.payments, undefined);
  await store.load(importedDoc(), '2026-12-03T23:40');
  assert.equal((await service.last()).plan.paymentsAsOf, '2026-12-03T23:40');
});

test('a failed refresh does not stop the next build', async () => {
  const service = new PlanService(planSources(new FakeTasks(sourcedTasks(), true)));
  await assert.rejects(service.refresh(), /source down/);
  assert.equal((await service.last()).plan.today, '2026-12-03');
  assert.equal(await service.pulledAt(), '2026-12-03T19:40');
});

test('the message of anything thrown', () => {
  assert.equal(messageOf(new Error('broken')), 'broken');
  assert.equal(messageOf('plain'), 'plain');
});

/** The sources of a plan with one task of «Harbor» kept in Vikha beside this source's. */
function withOwn(tasks: TaskSource): PlanSources & { readonly ownTasks: MemoryTasks } {
  const projects = new MemoryProjects([makeHarbor()]);
  const ownTasks = new MemoryTasks(undefined, projects);
  const changedAt = '2026-12-03T14:05';
  ownTasks.kept.set('ACME-1', { task: makeOwnTask('ACME-1'), history: [], comments: [], changedAt });
  return { ...planSources(tasks), projects, ownTasks };
}

test('a task kept in Vikha is drawn beside the source’s, and stays when the source is down', async () => {
  const plans = new PlanService(withOwn(new FakeTasks(sourcedTasks(), true)));
  await assert.rejects(plans.refresh(), /source down/u);
  const [both, theirs] = [await plans.last(), await new PlanService(planSources(new FakeTasks(sourcedTasks()))).last()];
  const keys = [both, theirs].map(({ plan }) => plan.items.map(({ key }) => key));
  assert.deepEqual(keys[0], [...(keys[1] ?? []), 'ACME-1']);
});

test('with nothing ever read from a source the plan is as of the last change of a task, and says nothing of a pull', async () => {
  const source = new NoCredentials(new JiraCache(mkdtempSync(join(tmpdir(), 'vikha-plan-'))));
  const { plan } = await new PlanService(withOwn(source)).last();
  assert.deepEqual([plan.asOf, 'sync' in plan, plan.items.length], ['2026-12-03T14:05', false, 1]);
});

test('a save of a task pulls nothing, and is on the plan at once', async () => {
  const [source, saved] = [new FakeTasks(sourcedTasks()), '2026-12-03T15:00'];
  const sources = withOwn(source);
  const plans = new PlanService(sources);
  const task = makeOwnTask('ACME-2');
  await plans.last();
  await plans.rebuiltAfter(
    () => Promise.resolve(sources.ownTasks.kept.set('ACME-2', { task, history: [], comments: [], changedAt: saved })),
    BY_ITSELF.heldStill,
  );
  const { items, asOf } = (await plans.last()).plan;
  assert.deepEqual([source.pulls, items.at(-1)?.key, asOf], [0, 'ACME-2', '2026-12-03T19:40']);
});

test('hours logged on a tracker’s task never stand on the task of Vikha that has its key, and a note says why', async () => {
  const [task] = sourcedTasks();
  assert.ok(task !== undefined);
  const logged = [{ person: 'dev-1', date: '2026-12-01', seconds: 3600 }];
  const theirs = ['ACME-1', 'ACME-9', 'AC-1'].map((key) => ({ ...task, item: { ...task.item, key }, logged }));
  const { plan, notes } = await new PlanService(withOwn(new FakeTasks(theirs))).last();
  assert.deepEqual(
    [plan.items.map(({ key, title }) => [key, title]), plan.worklogs.map(({ key }) => key)],
    [
      [
        ['AC-1', task.item.title],
        ['ACME-1', 'Checkout'],
      ],
      ['AC-1'],
    ],
  );
  assert.equal(notes.filter((note) => note.startsWith('Tracker project not shown: ACME,')).length, 1);
});
