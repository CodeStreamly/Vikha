// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of the plan as the chart draws it, for the plan's events: a plan with nothing in it, a milestone, a
 * payment and a procurement, each fresh and minimal, with only the fields a test asserts on overridden.
 *
 * @remarks
 * Every name and amount is invented. The defaults are pinned by `test/smoke/planFactories.test.ts`.
 */
import {
  loadRulesOf,
  type GanttCost,
  type GanttItem,
  type GanttPayment,
  type GanttPlan,
  type TimeOffEntry,
} from '@vikha/domain';
import type { PlanReading } from '../src/domain/planEvents.ts';

/** A plan of 3 Dec 2026 with project `site` and nothing else in it. */
export function makeEmptyPlan(over: Partial<GanttPlan> = {}): GanttPlan {
  return {
    today: '2026-12-03',
    asOf: '2026-12-03T19:40',
    historyStart: '2026-01-01',
    taskUrlBase: '',
    people: [],
    timeOff: [],
    projects: [{ id: 'site', name: 'Site', priority: 1, team: [] }],
    items: [],
    worklogs: [],
    payments: [],
    costs: [],
    ...over,
  };
}

/** Milestone «Launch» of the site, due 10 Dec 2026, in progress, never moved. */
export function makeMilestone(over: Partial<GanttItem> = {}): GanttItem {
  const milestone: GanttItem = {
    key: 'AC-1',
    type: 'epic',
    title: 'Launch',
    project: 'site',
    parent: null,
    epic: null,
    start: '2026-11-02',
    due: '2026-12-10',
    status: 'In Progress',
    cat: 'progress',
    assignee: null,
    estimate: null,
    spent: null,
    blocks: [],
    created: '2026-11-01',
    closed: null,
    history: [],
    labels: [],
  };
  return { ...milestone, ...over };
}

/** Payment «Milestone 1» of the site: 1,000 EUR due by contract on 1 Dec 2026, nothing received, no log. */
export function makePlanPayment(over: Partial<GanttPayment> = {}): GanttPayment {
  const terms = { amount: 1000, currency: 'EUR', dueByContract: '2026-12-01', termsDays: 0 };
  return {
    id: 'P-1',
    project: 'site',
    title: 'Milestone 1',
    epic: null,
    task: null,
    ...terms,
    invoices: [],
    received: [],
    ...over,
  };
}

/** Procurement «Design tool», a 50 USD monthly design tool of the site from Acme, with no log. */
export function makePlanCost(over: Partial<GanttCost> = {}): GanttCost {
  return {
    ...{ id: 'C-1', kind: 'tool', title: 'Design tool', vendor: 'Acme', project: 'site', amount: 50 },
    ...{ currency: 'USD', billing: 'month', from: '2026-12-01', to: null, seats: null, owner: null, note: '' },
    log: [],
    ...over,
  };
}

/** Dana's (`dev-1`) whole day off sick on Monday 7 Dec 2026. */
export function makeDayAway(over: Partial<TimeOffEntry> = {}): TimeOffEntry {
  const monday = '2026-12-07';
  return { ...{ from: monday, to: monday, hours: null }, person: 'dev-1', note: 'Sick', ...over };
}

/** The plan's events read on 3 Dec 2026 under the load's default rules. */
export function makeReading(over: Partial<PlanReading> = {}): PlanReading {
  return { today: '2026-12-03', load: loadRulesOf(null), ...over };
}
