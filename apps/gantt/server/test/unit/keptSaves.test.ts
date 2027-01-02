// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save that was kept is answered as kept, whatever the database does after it: a plan not drawn again costs the save
 * nothing, and what cannot be read to answer it is told as an answer lost, never as nothing kept.
 */
import assert from 'node:assert/strict';
import type { GanttItem } from '@vikha/domain';
import { test, vi } from 'vitest';
import { afterKept } from '../../src/application/afterSave.ts';
import { PaymentsService } from '../../src/application/money.ts';
import { OwnTasksService } from '../../src/application/ownTasks.ts';
import { LostAnswerError, StoreAwayError, type OwnTasksStore } from '../../src/application/ports.ts';
import { changeSaidPriorities, givePriorities } from '../../src/application/priorities.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { changeSaidWork, type AgentChanger } from '../../src/application/work.ts';
import type { PrioritySaid } from '../../src/domain/prioritySaid.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { teamFrom } from '../../src/domain/team.ts';
import type { WorkSaid } from '../../src/domain/workSaid.ts';
import { makeEmail } from '../factories.ts';
import { MemoryTasks } from '../memoryTasks.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeAskedOnce, makeOwnTask, makeTaskChanging, makeTold } from '../ownTasks.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makePaymentSent, standingChange } from '../openPayments.ts';
import { MemoryWork } from '../memoryWork.ts';
import { makeChoice, makePriorityGiven } from '../priorities.ts';
import { atAcme, MemoryProjects } from '../projects.ts';
import { askerWith, saverOf, taskAskerBy } from '../savers.ts';
import { KeptReports } from '../serving.ts';
import { loadedPayments, MemoryPayments } from '../support.ts';
import { makeMoving } from '../work.ts';

/** The number of the last change, which every save moves, and whose ask at this place after the first save fails once. */
class Changes {
  #failing: number | null;
  #number = 0;
  #asked = Number.NEGATIVE_INFINITY;

  /** Failing at this place, counted from one; never for null. */
  constructor(failing: number | null) {
    this.#failing = failing;
  }

  /** What the save answers, its number moved and the asks counted from it on. */
  async after<T>(saving: Promise<T>): Promise<T> {
    const saved = await saving;
    this.#number += 1;
    this.#asked = 0;
    return saved;
  }

  /** The number, or the database away. */
  readonly last = (): Promise<number> => {
    this.#asked += 1;
    if (this.#asked !== this.#failing) return Promise.resolve(this.#number);
    this.#failing = null;
    return Promise.reject(new StoreAwayError('The database is busy'));
  };
}

/** The tasks of «Harbor», one alone, and their service over a database that fails at this read after a save. */
function harborTasks(failing: number | null): {
  readonly store: MemoryTasks;
  readonly tasks: OwnTasksService;
  readonly reporter: KeptReports;
} {
  const [projects, changes, reporter] = [new MemoryProjects([makeHarbor()]), new Changes(failing), new KeptReports()];
  const store = new MemoryTasks(undefined, projects);
  const task = makeOwnTask('NEW-1');
  store.kept.set('NEW-1', { ...makeTold(task), task });
  const saving: OwnTasksStore = {
    all: () => store.all(),
    make: (making) => changes.after(store.make(making)),
    change: (...change) => changes.after(store.change(...change)),
    say: (said) => changes.after(store.say(said)),
  };
  const sources = { ...makePlanSources(new MemoryPayments()), projects, ownTasks: store };
  const plans = new PlanService({ ...sources, lastChange: changes.last, reporter });
  return { store, reporter, tasks: new OwnTasksService({ store: saving, plans, clock: sources.clock, keys: atAcme }) };
}

/** Who saves here: one who sees everything. */
const ASKER = taskAskerBy('dev-1');

/** What a save of a task does, and the title of the task it answers with. */
const SAVES: [string, (tasks: OwnTasksService) => Promise<GanttItem>, string][] = [
  ['a task made', async (tasks) => (await tasks.add(ASKER, makeAskedOnce())).item, 'Checkout'],
  [
    'a task changed',
    async (tasks) => (await tasks.change(ASKER, 'NEW-1', makeTaskChanging({}, { title: 'Pay' }))).item,
    'Pay',
  ],
  ['a comment', async (tasks) => (await tasks.comment(ASKER, 'NEW-1', { text: 'Ready?' })).item, 'Checkout'],
];

test.each(SAVES)(
  '%s is answered as kept when the plan could not be drawn right after it, which is reported',
  async (_what, save, title) => {
    const { tasks, reporter } = harborTasks(1);
    const answered = await save(tasks);
    assert.deepEqual(
      [answered.title, reporter.reports.map(([error]) => String(error))],
      [title, ['Error: The database is busy']],
    );
  },
);

test.each(SAVES)(
  '%s is told as one that may have been kept when it could not be read to be answered',
  async (_what, save) => {
    const { tasks } = harborTasks(2);
    await assert.rejects(save(tasks), LostAnswerError);
  },
);

test('a task asked for again under the same id after a lost answer is the one already made', async () => {
  const { tasks, store } = harborTasks(2);
  await assert.rejects(tasks.add(ASKER, makeAskedOnce()), LostAnswerError);
  const { key } = (await tasks.add(ASKER, makeAskedOnce())).item;
  assert.deepEqual([key, [...store.kept.keys()]], ['ACME-1', ['NEW-1', 'ACME-1']]);
});

test('a payment added is answered as kept when the plan could not be drawn after it, and the next read has it', async () => {
  const [store, changes, reporter] = [await loadedPayments(), new Changes(1), new KeptReports()];
  const add = store.add.bind(store);
  store.add = (...asked) => changes.after(add(...asked));
  const sources = makePlanSources(store);
  const plans = new PlanService({ ...sources, lastChange: changes.last, reporter });
  const money = new PaymentsService({ payments: store, plans, clock: sources.clock });
  const asked = { ...saverOf(OWNERS_RIGHTS), change: standingChange('payment.add') };
  const added = await money.add(makePaymentSent(), asked);
  const { payments = [] } = (await plans.last()).plan;
  assert.deepEqual([payments.filter(({ id }) => id === added.id), reporter.reports.length], [[added], 1]);
});

test('a save before any plan was read draws none', async () => {
  const { tasks, payments, ...sources } = makePlanSources(new MemoryPayments());
  const pulled = vi.fn(() => tasks.tasks());
  const plans = new PlanService({ ...sources, payments, tasks: { ...tasks, tasks: pulled } });
  await plans.rebuiltAfter(() => Promise.resolve(), saverOf(OWNERS_RIGHTS).heldStill);
  assert.equal(pulled.mock.calls.length, 0);
});

test('a database away after a save is told as an answer lost, in words of its own, with what it said kept beside', async () => {
  const away = new StoreAwayError('The database is busy');
  await assert.rejects(
    afterKept(() => Promise.reject(away)),
    { name: 'Error', message: 'The save was kept, and what follows it could not be done', cause: away },
  );
});

test('what fails after a save for another reason than the database is told as it is', async () => {
  const broken = new Error('no such column');
  await assert.rejects(
    afterKept(() => Promise.reject(broken)),
    broken,
  );
});

/** What the lists are changed over. */
type ListSources = Parameters<typeof changeSaidWork>[0];

/** The lists kept, the plan with «Harbor» on it, which answers this many reads and is then away, and nobody's team. */
function leavingAfter(reads: number): ListSources & { readonly work: MemoryWork } {
  const plans = new PlanService({
    ...makePlanSources(new MemoryPayments()),
    projects: new MemoryProjects([makeHarbor()]),
  });
  let left = reads;
  const last = (): ReturnType<PlanService['last']> => {
    left -= 1;
    return left < 0 ? Promise.reject(new StoreAwayError('The database is away')) : plans.last();
  };
  const rebuiltAfter: PlanService['rebuiltAfter'] = (save) => save(async () => (await plans.last()).plan);
  const work = new MemoryWork();
  work.ranked = { ...work.ranked, projects: () => new Set(['harbor']) };
  return { work, plan: { last, rebuiltAfter }, workspace: { team: () => Promise.resolve(teamFrom({})) } };
}

/** An agent of one who may change every list. */
const CHANGER: AgentChanger = {
  ...{ ...saverOf(OWNERS_RIGHTS), lead: '', reader: askerWith(OWNERS_RIGHTS) },
  ...{ by: makeEmail(), comment: 'agreed', moving: makeMoving() },
};

/** «Harbor» given two of the priorities, none of its tasks having the third. */
const GIVEN = {
  project: 'harbor',
  asked: () => makePriorityGiven({ priorities: makeChoice(), moves: [{ from: 'normal', to: 'low', n: 0 }] }),
};

/** «Later» and «Testing», added in words. */
const [PRIORITY, STATUS]: [PrioritySaid, WorkSaid] = [
  { action: 'priority.add', name: 'Later', color: 'blue', note: null },
  { action: 'work.add', list: 'statuses', name: 'Testing', means: 'review' },
];

/** A change of the lists that is answered by what the plan says then, and how often the plan is read before it. */
const LISTS: [string, (sources: ListSources) => Promise<unknown>, number][] = [
  ['the priorities a project was given', (sources) => givePriorities(sources, GIVEN, CHANGER), 1],
  ['a priority an agent added', (sources) => changeSaidPriorities(sources, PRIORITY, CHANGER), 0],
  ['a status an agent added', (sources) => changeSaidWork(sources, STATUS, CHANGER), 1],
];

test.each(LISTS)(
  '%s is told as maybe kept when the plan could not be read to be answered',
  async (_what, change, reads) => {
    const sources = leavingAfter(reads);
    await assert.rejects(change(sources), LostAnswerError);
    assert.equal(sources.work.lines.length, 1);
  },
);
