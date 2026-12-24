// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of what a file is exported from: a workspace's settings as its members read them, and a plan of two
 * projects with money in each.
 *
 * @remarks
 * Every name, address and amount is invented. Pinned by `test/smoke/exportFactories.test.ts`.
 */
import type { GanttPlan, LogEntry, UnplacedPayment, WorkspaceView } from '@vikha/domain';
import { makeEmail } from './factories.ts';
import { makeEmptyPlan, makeMilestone, makePeopleAway, makePlanCost, makePlanPayment } from './planning.ts';
import { makeAutomation, makeWorkspaceHolidays } from './workspaces.ts';

/** Acme's settings as its owner reads them: Trackly's address with a token set, one automation, Dana on the team. */
export function makeWorkspaceView(over: Partial<WorkspaceView> = {}): WorkspaceView {
  const tracker = { site: 'https://acme.example', email: 'pm@acme.example', project: 'ACME', prioritiesPage: '42' };
  return {
    name: 'Acme',
    logo: null,
    address: 'acme',
    tracker: { ...tracker, tokenSet: true, fields: null, statuses: null },
    ...{ calendar: 'time-off@acme.example', teamCalendar: null, connectsCalendar: false },
    timezone: 'Europe/Kyiv',
    holidays: makeWorkspaceHolidays(),
    team: [
      { id: 'dev-1', name: 'Dana', email: makeEmail() },
      { id: 'pm-1', name: 'Pat', email: '' },
    ],
    ai: null,
    automations: [makeAutomation()],
    problems: { to: 'email', email: makeEmail('help') },
    fixed: [],
    example: false,
    ...over,
  };
}

/** A receivable of 5 USD off the chart: of no project unless one is given. */
export function makeUnplaced(over: Partial<UnplacedPayment> = {}): UnplacedPayment {
  const terms = { title: 'Lost', amount: 5, currency: 'USD', dueByContract: null, received: [] };
  return { id: 'P-7', label: 'Acme', reason: 'noProject', ...terms, ...over };
}

/** A line of a payment's history: Pat edited its terms, which were of this project before. */
export function makeMovedFrom(project: string): NonNullable<UnplacedPayment['log']>[number] {
  const line: LogEntry<'payment.edit'> = {
    at: '2026-12-02T10:00',
    by: 'pm-1',
    action: 'payment.edit',
    summary: `Moved from ${project}`,
    comment: 'annex 2',
  };
  const { title, amount, currency, dueByContract, termsDays } = makePlanPayment();
  return { ...line, before: { project, title, amount, currency, dueByContract, termsDays, step: 0 } };
}

/**
 * The site with Dana's task and the app with Pat's milestone it is under; a payment and a procurement of each, a
 * procurement of no project that Lee (`dev-9`) owns, three receivables off the chart, everyone away sick once.
 */
export function makeTwoProjectPlan(over: Partial<GanttPlan> = {}): GanttPlan {
  return makeEmptyPlan({
    ...makePeopleAway(['dev-1', 'pm-1', 'dev-9']),
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [id === 'site' ? 'dev-1' : 'pm-1'] })),
    items: [
      makeMilestone({ type: 'task', assignee: 'dev-1', parent: 'AC-9', blockedBy: ['AC-9'] }),
      makeMilestone({ key: 'AC-9', project: 'app', assignee: 'pm-1', blocks: ['AC-1'] }),
    ],
    worklogs: [
      { person: 'dev-1', date: '2026-12-01', hours: 2, key: 'AC-1' },
      { person: 'pm-1', date: '2026-12-01', hours: 3, key: 'AC-9' },
    ],
    payments: [makePlanPayment(), makePlanPayment({ id: 'P-2', project: 'app' })],
    unplaced: [
      makeUnplaced(),
      makeUnplaced({ id: 'P-8', project: 'site', reason: 'noDate', log: [makeMovedFrom('app')] }),
      makeUnplaced({ id: 'P-9', project: 'app', reason: 'noDate' }),
    ],
    finance: { reporting: 'USD', rates: { USD: 1, EUR: 1.1 }, paidShare: 0.95 },
    costs: [
      makePlanCost(),
      makePlanCost({ id: 'C-2', project: 'app' }),
      makePlanCost({ id: 'C-3', project: null, owner: 'dev-9' }),
    ],
    ...over,
  });
}
