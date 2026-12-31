// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Plans drawn at random over three projects, for the tests of what a person receives: every task, payment, procurement
 * and history names others at random, those of other projects among them.
 *
 * @remarks
 * Each text and key says whose it is and which right gives it, as `whose:kind`, so a test reads from what a person was
 * sent what each word of it takes. `whose` is a project, a person, `none` (no project) or `gone` (a task no plan
 * holds). The kinds: `work` takes the project; `money` the project and its money; `day`, which names a payment, the
 * project and its payments or its milestones' acceptance; `naming` the project and the right to
 * see or change what projects are called; `decided` the project and being inside the team; `card`, `agreement` and
 * `away` are a person's.
 */
import { fc } from '@fast-check/vitest';
import type {
  GanttCost,
  GanttItem,
  GanttPayment,
  GanttPerson,
  GanttPlan,
  PaymentQuestion,
  TimeOffEntry,
} from '@vikha/domain';
import { historyStartOf } from '../src/domain/planDates.ts';
import { makeAgreement } from './cards.ts';
import { makeCheckDecision } from './decisions.ts';
import { PROJECTS } from './drawnAccess.ts';
import { makeLogEntry } from './factories.ts';
import { makeQuestion } from './openPayments.ts';
import { makeDayAway, makeEmptyPlan, makeMilestone, makePlanCost, makePlanPayment } from './planning.ts';

/** The people of every drawn plan. */
export const PEOPLE = ['ann', 'ben', 'cleo'] as const;

/** One of the people. */
const person = fc.constantFrom(...PEOPLE);

/** One of the projects. */
const project = fc.constantFrom(...PROJECTS);

/** The keys of the plan's tasks: of each project one of its work and an invoice one. */
const KEYS = PROJECTS.flatMap((id) => [`${id}:work`, `${id}:money`]);

/** The key of any task, one no plan holds among them. */
const key = fc.constantFrom(...KEYS, 'gone:money');

/** Some of the keys. */
const keys = fc.subarray([...KEYS, 'gone:money'], { maxLength: 3 });

/** What a task is: a milestone, ongoing work, or a task under either. */
const KIND = { type: fc.constantFrom('epic', 'task'), isOngoing: fc.boolean() } as const;

/** The task of this key, of any kind, linked to any others. */
function drawnItem(own: string): fc.Arbitrary<GanttItem> {
  const isInvoice = own.endsWith(':money');
  const [of = null] = own.split(':');
  return fc
    .record({ parent: key, epic: key, blocks: keys, blockedBy: keys, assignee: fc.option(person), by: person, ...KIND })
    .map(({ by, isOngoing, ...links }) => {
      const history = [{ field: 'due' as const, from: null, to: '2026-12-10', by, at: '2026-12-02' }];
      const said = {
        key: own,
        title: own,
        project: of,
        ...(isInvoice ? { invoice: true } : {}),
        ...(isOngoing ? { loe: true } : {}),
      };
      return makeMilestone({ ...links, ...said, history });
    });
}

/** That a payment of this project depends on something, said by anyone. */
function drawnQuestion(of: string): fc.Arbitrary<PaymentQuestion> {
  return person.map((by) => makeQuestion({ on: `${of}:money`, by }));
}

/** The payment of this project, any task its own, in question or not, after any moves from project to project. */
function drawnPayment(of: string): fc.Arbitrary<GanttPayment> {
  const own = `${of}:day`;
  const asked = fc.option(drawnQuestion(of));
  return fc
    .record({ epic: key, task: key, from: fc.array(project, { maxLength: 3 }), by: person, question: asked })
    .map(({ epic, task, from, by, question }) => {
      const log = from.map((was, step) => {
        const summary = `Moved from ${was}:money to ${from[step + 1] ?? of}:money`;
        const before = { ...makePlanPayment({ project: was, title: `${was}:money` }), step };
        const { title, amount, currency, dueByContract, termsDays } = before;
        const terms = { project: was, title, amount, currency, dueByContract, termsDays, step };
        return { ...makeLogEntry('payment.edit' as const, { by, summary, comment: summary }), before: terms };
      });
      return makePlanPayment({ id: own, title: own, project: of, epic, task, question, log });
    });
}

/** The procurement of this project (`none`: of no project), a fee for any payments, its history naming any project. */
function drawnCost(of: string): fc.Arbitrary<GanttCost> {
  return fc
    .record({ paid: fc.subarray([...PROJECTS]), was: project, owner: fc.option(person), by: person })
    .map(({ paid, was, owner, by }) => {
      const own = `${of}:money`;
      const named = { id: own, title: own, vendor: own, note: own, project: of === 'none' ? null : of };
      const log = [makeLogEntry('cost.edit' as const, { by, summary: `Moved from ${was}:money`, comment: own })];
      return makePlanCost({ ...named, kind: 'fee', owner, payments: paid.map((id) => `${id}:day`), log });
    });
}

/** The person with a card, an agreement and days of leave, changed by anyone. */
function drawnPerson(id: string): fc.Arbitrary<GanttPerson> {
  return person.map((by) => {
    const contacts = { role: `${id}:card`, email: `${id}:card`, chat: `${id}:card`, tz: 'Europe/Kyiv' };
    const agreed = makeAgreement({ terms: `${id}:agreement` });
    const said = { by, summary: `${id}:agreement`, comment: `${id}:agreement` };
    const card = { ...contacts, ...agreed, log: [makeLogEntry('person.edit' as const, said)] };
    return { id, name: id, short: 'P', norm: 40, card, leave: { days: 24 } };
  });
}

/** Time off of the person, wherever it stands, entered by anyone. */
function drawnAway(id: string): fc.Arbitrary<TimeOffEntry> {
  const state = fc.constantFrom('asked', 'approved', 'declined', 'withdrawn');
  return fc.record({ state, by: person }).map(({ state: stands, by }) => {
    const said = { by, summary: `${id}:away`, comment: `${id}:away` };
    const log = [makeLogEntry('timeOff.ask' as const, said)];
    return makeDayAway({ person: id, note: `${id}:away`, reason: `${id}:away`, state: stands, log });
  });
}

/** The records of a plan, each project's and each person's. */
const records = fc.record({
  items: fc.tuple(...KEYS.map(drawnItem)),
  payments: fc.tuple(...PROJECTS.map(drawnPayment)),
  costs: fc.tuple(...[...PROJECTS, 'none'].map(drawnCost)),
  people: fc.tuple(...PEOPLE.map(drawnPerson)),
  timeOff: fc.tuple(...PEOPLE.map(drawnAway)),
  logged: fc.array(fc.record({ person, key: fc.constantFrom(...KEYS) }), { maxLength: 6 }),
  by: person,
});

/** The projects of the plan, each with who holds its tasks and who renamed it. */
function projectsOf(items: readonly GanttItem[], by: string): GanttPlan['projects'] {
  return PROJECTS.map((id) => {
    const holders = items.flatMap(({ project: of, assignee }) => (of === id && assignee !== null ? [assignee] : []));
    const said = { by, summary: `${id}:naming`, comment: `${id}:naming` };
    const before = { name: `${id}:naming`, code: null, formerNames: [], step: 0 };
    const log = [{ ...makeLogEntry('project.edit' as const, said), before }];
    return { id, name: `${id}:work`, priority: 1, team: [...new Set(holders)], log };
  });
}

/** What the plan holds beside the drawn records: a receivable off the chart, and what was decided about each project. */
function besideThem(by: string): Partial<GanttPlan> {
  const lost = { id: 'gone:money', label: 'gone:money', title: 'gone:money', amount: 5, currency: 'USD' };
  const checks = [...PROJECTS, null].map((of) =>
    makeCheckDecision({ rule: 'overdue', project: of, by, comment: `${of ?? 'none'}:decided` }),
  );
  return {
    unplaced: [{ ...lost, dueByContract: null, received: [], reason: 'noProject' }],
    finance: { reporting: 'USD', rates: { USD: 1 }, paidShare: 1 },
    checks,
    marks: Object.fromEntries(KEYS.map((own) => [own, { shared: true }])),
  };
}

/** Any plan of the three projects and the three people. */
export const plans: fc.Arbitrary<GanttPlan> = records.map(({ logged, by, ...drawn }) => {
  const plan = makeEmptyPlan({
    ...drawn,
    ...besideThem(by),
    projects: projectsOf(drawn.items, by),
    worklogs: logged.map((one) => ({ ...one, date: '2026-12-01', hours: 2 })),
  });
  return { ...plan, historyStart: historyStartOf(plan.items, plan.today) };
});
