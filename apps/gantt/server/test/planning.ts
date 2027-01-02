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
  type DateChange,
  type GanttCost,
  type GanttItem,
  type GanttPayment,
  type GanttPlan,
  type TimeOffEntry,
} from '@vikha/domain';
import { makeTrackedLink } from './links.ts';
import { rightsTo } from './rights.ts';
import type { PlanReading } from '../src/domain/planEvents.ts';
import { planSeen, type Viewer } from '../src/domain/seen.ts';
import { type Access, ROLE_TEMPLATES } from './setAreas.ts';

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
    links: [],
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
    began: null,
    closed: null,
    history: [],
    labels: [],
  };
  return { ...milestone, ...over };
}

/** A move of a milestone's due day from 1 to 10 Dec 2026, made by Dana on 2 Dec. */
export function makeMove(over: Partial<DateChange> = {}): DateChange {
  return { field: 'due', from: '2026-12-01', to: '2026-12-10', by: 'Dana', at: '2026-12-02', ...over };
}

/** These people on the plan, named by their ids, each away sick on 7 Dec 2026. */
export function makePeopleAway(ids: readonly string[]): Pick<GanttPlan, 'people' | 'timeOff'> {
  return {
    people: ids.map((id) => ({ id, name: `Person ${id}`, short: 'P', norm: 40 })),
    timeOff: ids.map((person) => makeDayAway({ person })),
  };
}

/**
 * A plan of the site with a task under an invoice task of an invoice milestone, blocking both and a milestone; Dana
 * holds the task and Lee (`dev-9`) alone the invoice task, with an hour on each.
 */
export function makeInvoicedPlan(over: Partial<GanttPlan> = {}): GanttPlan {
  const [milestone, invoice] = ['AC-8', 'AC-7'];
  return makeEmptyPlan({
    ...makePeopleAway(['dev-1', 'pm-1', 'dev-9']),
    projects: [{ id: 'site', name: 'Site', priority: 1, team: ['dev-1', 'dev-9'] }],
    items: [
      makeMilestone({ type: 'task', assignee: 'dev-1', parent: invoice, epic: milestone, blocks: [invoice, 'AC-2'] }),
      makeMilestone({ key: 'AC-2' }),
      makeMilestone({ key: invoice, type: 'task', epic: milestone, assignee: 'dev-9', invoice: true }),
      makeMilestone({ key: milestone, title: 'Invoiced', due: '2026-12-01', invoice: true }),
    ],
    links: [invoice, 'AC-2'].map((from) => makeTrackedLink(from, 'AC-1')),
    worklogs: [
      { person: 'dev-1', date: '2026-12-01', hours: 1, key: 'AC-1' },
      { person: 'dev-9', date: '2026-12-01', hours: 1, key: invoice },
    ],
    ...over,
  });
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

/** The owner's rights with these areas changed, over these projects. */
export function makeAreasAccess(areas: Partial<Access['areas']> = {}, projects: Access['projects'] = 'all'): Access {
  return { projects, areas: { ...ROLE_TEMPLATES.owner.areas, ...areas } };
}

/** One with this access, this person of the plan (none unless given), in a workspace whose own people are these. */
export function makeViewer(access: Access, person: string | null = null, team: readonly string[] = []): Viewer {
  return { rights: rightsTo(access, person), team: new Set(team) };
}

/** The viewer with their rights read over this plan, the people of a project whoever holds a task of it. */
export function viewerOver({ projects, items, people }: GanttPlan, viewer: Viewer): Viewer {
  const teamOf = (id: string): string[] =>
    items.flatMap(({ project, assignee }) => (project === id && assignee !== null ? [assignee] : []));
  const ground = { people, projects: projects.map(({ id, team }) => ({ id, team: [...team, ...teamOf(id)] })) };
  return { ...viewer, rights: viewer.rights.over(ground) };
}

/** The plan as one with these rights, read over the plan itself, is sent it. */
export function planSentTo(plan: GanttPlan, viewer: Viewer): GanttPlan {
  return planSeen(plan, viewerOver(plan, viewer));
}
