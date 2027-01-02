// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of the plan for the load and payment rules: each fresh and minimal, overridden only in what a test asserts.
 *
 * @remarks
 * The plan's day is Thursday 3 Dec 2026, so this week starts on Monday 30 Nov and the next on 7 Dec. Every name is
 * invented. The defaults are pinned by `plans.test.ts`.
 */
import type { LoadRules } from '../src/load.ts';
import type { CheckDecision, Dismissal } from '../src/decisions.ts';
import type { LogEntry } from '../src/history.ts';
import type { PersonCard } from '../src/personCard.ts';
import type { Problem, ProblemRule } from '../src/problem.ts';
import type { ProblemSettings } from '../src/problemSettings.ts';
import type { GanttCost } from '../src/cost.ts';
import type {
  GanttFinance,
  GanttItem,
  GanttPayment,
  GanttPerson,
  GanttPlan,
  UnplacedPayment,
  Worklog,
} from '../src/plan.ts';
import type { DateChange } from '../src/task.ts';
import type { TimeOffEntry } from '../src/timeOff.ts';
import type { PayDay, PaymentOut } from '../src/unsettled.ts';

/** A plan of Thursday 3 Dec 2026 with nobody and nothing in it. */
export function makePlan(over: Partial<GanttPlan> = {}): GanttPlan {
  return {
    ...{ today: '2026-12-03', asOf: '2026-12-03T09:00', historyStart: '2026-01-01', taskUrlBase: '' },
    ...{ people: [], timeOff: [], projects: [], items: [], links: [], worklogs: [] },
    ...over,
  };
}

/** A task of Dana's, 10 hours, open, on the days of 7 to 11 Dec 2026, under no milestone. */
export function makeWork(over: Partial<GanttItem> = {}): GanttItem {
  return {
    ...{ key: 'AC-1', type: 'task', title: 'Checkout', project: 'site', parent: null, epic: null },
    ...{ start: '2026-12-07', due: '2026-12-11', status: 'In Progress', cat: 'progress', assignee: 'dana' },
    ...{
      estimate: 10,
      spent: null,
      blocks: [],
      created: '2026-11-01',
      began: null,
      closed: null,
      history: [],
      labels: [],
    },
    ...over,
  };
}

/** 40 hours of work of the milestone over ten working days, four of them passed, in progress: 16 hours planned, 8 earned. */
export function makeBuilding(over: Partial<GanttItem> = {}): GanttItem {
  return makeWork({ epic: 'AC-9', start: '2026-11-30', due: '2026-12-11', estimate: 40, ...over });
}

/** Dana, 40 hours a week. */
export function makePerson(over: Partial<GanttPerson> = {}): GanttPerson {
  return { id: 'dana', name: 'Dana', short: 'D', norm: 40, ...over };
}

/** Dana's whole day off on Wednesday 9 Dec 2026. */
export function makeTimeOff(over: Partial<TimeOffEntry> = {}): TimeOffEntry {
  return { person: 'dana', from: '2026-12-09', to: '2026-12-09', note: 'Holiday', hours: null, ...over };
}

/** Two hours Dana logged on her task on Tuesday 1 Dec 2026. */
export function makeWorklog(over: Partial<Worklog> = {}): Worklog {
  return { person: 'dana', date: '2026-12-01', hours: 2, key: 'AC-1', ...over };
}

/** The load's default rules: underload below 70 %, overload above 100 %, six weeks ahead, nothing else set. */
export function makeLoadRules(over: Partial<LoadRules> = {}): LoadRules {
  return { loadUnder: 70, loadOver: 100, horizonWeeks: 6, hoursMonth: new Map(), hiddenPeople: [], ...over };
}

/** The problems' default settings: blocked for three working days at most, a milestone near from two weeks ahead, the default load, nothing switched off. */
export function makeProblemSettings(over: Partial<ProblemSettings> = {}): ProblemSettings {
  return {
    blockedLimit: 3,
    soonDays: 14,
    load: makeLoadRules(),
    hiddenProjects: [],
    isEmptyHidden: false,
    ongoing: new Set(),
    ...over,
  };
}

/** The problem of this rule on the default work, telling nothing more. */
export function makeProblem(rule: ProblemRule, over: Partial<Problem> = {}): Problem {
  return { id: `${rule}:AC-1`, rule, msg: rule, key: 'AC-1', project: 'site', args: {}, ...over };
}

/** Who decided about a problem, when and why: Dana, on 3 Dec 2026. */
const DECIDED = { by: 'dana', at: '2026-12-03T10:00', comment: 'Not our practice' };

/** The check of overdue work, switched off in the site. */
export function makeCheck(over: Partial<CheckDecision> = {}): CheckDecision {
  return { rule: 'overdue', project: 'site', on: false, ...DECIDED, ...over };
}

/** The default work's being overdue said not to be a problem, resting on nothing. */
export function makeDismissal(over: Partial<Dismissal> = {}): Dismissal {
  return { id: 'overdue:AC-1', rule: 'overdue', project: 'site', facts: '', returned: false, ...DECIDED, ...over };
}

/** Reports in euros, a payment counted as paid from 95 % of its amount. */
export function makeFinance(over: Partial<GanttFinance> = {}): GanttFinance {
  return { reporting: 'EUR', rates: {}, paidShare: 0.95, ...over };
}

/** What a payment of a milestone and what one who does not see the payments is told of it have alike. */
const BY_MILESTONE = {
  ...{ id: 'P-1', project: 'site', title: 'Milestone 1', epic: 'AC-9', task: null, currency: 'EUR' },
  ...{ dueByContract: '2026-12-15', termsDays: 10 },
} as const;

/** A payment of a milestone: 1,000 EUR by contract on 15 Dec 2026, 10 days after the invoice, none sent. */
export function makePayment(over: Partial<GanttPayment> = {}): GanttPayment {
  return { ...BY_MILESTONE, amount: 1000, invoices: [], received: [], ...over };
}

/** A payment taken out by Dana on 2 Dec 2026: it will not come. */
export function makeTakenOut(over: Partial<PaymentOut> = {}): PaymentOut {
  return { kind: 'wontCome', comment: 'the client stopped the work', by: 'dana', at: '2026-12-02T10:00', ...over };
}

/** What makes a payment no agreed money, each on its own: two reasons for no amount, a question, and taken out. */
export const UNSETTLED = [
  { amount: null, amountWhy: 'notAgreed' },
  { amount: null, amountWhy: 'client', awaitedSince: '2026-11-20' },
  { question: { on: 'the board decides', by: 'dana', at: '2026-12-01T10:00' } },
  { out: makeTakenOut({ kind: 'mistake' }) },
] as const satisfies readonly Partial<GanttPayment>[];

/** The site's payment by a milestone's acceptance, as one who does not see the payments is told of it. */
export function makePayDay(over: Partial<PayDay> = {}): PayDay {
  const untold = { amount: 0, closed: true, amountWhy: null, awaitedSince: null, question: null } as const;
  return { ...BY_MILESTONE, ...untold, trigger: 'after', invoices: [], received: [], ...over };
}

/** A design tool of the site at 50 USD a month from 1 Dec 2026, without end, owned by nobody. */
export function makeCost(over: Partial<GanttCost> = {}): GanttCost {
  const paid = { from: '2026-12-01', billing: 'month', currency: 'USD', amount: 50 } as const;
  const unset = { to: null, seats: null, owner: null, note: '' };
  return {
    id: 'C-1',
    title: 'Design tool',
    kind: 'tool',
    vendor: 'Acme',
    project: 'site',
    log: [],
    ...paid,
    ...unset,
    ...over,
  };
}

/** 1,000 EUR by contract on 15 Dec 2026 for a project the plan does not have, nothing received. */
export function makeUnplaced(over: Partial<UnplacedPayment> = {}): UnplacedPayment {
  return {
    ...{ id: 'P-9', label: 'Lumen Works', title: 'Advance', amount: 1000, currency: 'EUR' },
    ...{ dueByContract: '2026-12-15', received: [], reason: 'noProject' },
    ...over,
  };
}

/** A change this person made on 3 Dec 2026, with no words. */
export function makeLogged<A extends string>(action: A, by: string): LogEntry<A> {
  return { at: '2026-12-03T10:00', by, action, summary: '', comment: '' };
}

/** A card with nothing said on it but one change, made by this person. */
export function makeCardBy(by: string): PersonCard {
  return { role: '', email: '', chat: '', tz: '', log: [makeLogged('person.edit', by)] };
}

/** This person's move of a due day to 11 Dec 2026, made on 1 Dec. */
export function makeMoved(by: string): DateChange {
  return { field: 'due', from: null, to: '2026-12-11', by, at: '2026-12-01' };
}
