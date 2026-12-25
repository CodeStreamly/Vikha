// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data and fakes, all invented: no client data.
 *
 * @remarks
 * Emails, record ids, amounts and days are drawn from the shared domain's generator, which starts over before every
 * test of a file that reaches this module. What is typed here is a fixed default or one of the references below.
 */
import { beforeEach } from 'node:test';
import type { GanttCost, GanttPayment, PaymentLogEntry } from '../../design-system/index.d.ts';
import type { ErrorReporter, ReportContext, PlanSource, PulledPlan, SharedSettings } from '../src/application/ports.ts';
import type { ServerPlan } from '../src/domain/plan.ts';
import type { PlanSync, ServerUpdates } from '@vikha/domain';
import { inventAmount, inventDay, inventDays, inventPerson, inventRecordId, startOver } from '@vikha/domain/testing';

beforeEach(() => {
  startOver();
});

/** What the factories refer to: a project, its tasks, who of the team enters changes, and the domain of the emails. */
const PLAN = { project: 'p1', tasks: ['DEMO-1', 'DEMO-2'], member: 'dev-1', domain: 'acme.example' } as const;

/** A plan with these task keys and nothing else on it, as the server sends it; its history starts before them. */
export function plan(items: readonly string[] = PLAN.tasks): ServerPlan {
  const [historyStart, created, today] = inventDays();
  const task = { type: 'task', project: PLAN.project, parent: null, epic: null, start: null, due: null } as const;
  const open = { status: 'To Do', cat: 'todo', assignee: null, estimate: null, spent: null, closed: null } as const;
  return {
    today,
    asOf: `${today}T19:40`,
    paymentsAsOf: `${today}T19:41`,
    historyStart,
    jiraBase: 'https://example.atlassian.net/browse/',
    people: [],
    timeOff: [],
    projects: [],
    items: items.map((key) => ({ ...task, ...open, key, title: key, created, blocks: [], history: [] })),
  };
}

/** How the pulls of the tasks go: from Acme's own board, its times in Kyiv, the last one done, unless changed. */
export function makeSync(over: Partial<PlanSync> = {}): PlanSync {
  return { source: 'Acme board', timezone: 'Europe/Kyiv', ...over };
}

/** A PlanSource whose answers are given: a plan, or an error. */
export function source(
  refreshAnswer: PulledPlan | Error,
  lastAnswer: PulledPlan | Error,
): PlanSource & { calls: string[] } {
  const calls: string[] = [];
  const answer = async (name: string, a: PulledPlan | Error): Promise<PulledPlan> => {
    calls.push(name);
    if (a instanceof Error) throw a;
    return a;
  };
  return { calls, refresh: () => answer('refresh', refreshAnswer), last: () => answer('last', lastAnswer) };
}

/** A fake ErrorReporter: what it was given, each as the error's message and the context. */
export function reporter(): ErrorReporter & { reports: [string, ReportContext][] } {
  const reports: [string, ReportContext][] = [];
  return {
    reports,
    report: (error, context) => {
      reports.push([error instanceof Error ? error.message : String(error), context]);
    },
  };
}

/** A fake local server: the requests it was asked, and the fetch that asks it. */
interface FakeServer {
  calls: string[];
  fetchFn: (
    input: string,
    init: { method: string; body?: string },
  ) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
}

/** A fake of the local server: every request is answered with this status and JSON body, and recorded. */
export function fakeServer(status: number, body: unknown): FakeServer {
  const calls: string[] = [];
  const fetchFn: FakeServer['fetchFn'] = async (input, init) => {
    calls.push(`${init.method} ${input} ${init.body ?? ''}`.trim());
    return { ok: status === 200, status, json: async () => body };
  };
  return { calls, fetchFn };
}

/** The server's answer about versions: 1.4.0 with the button, 1.5.0 newer; `over` changes some of it. */
export function serverUpdates(over: Partial<ServerUpdates> = {}): ServerUpdates {
  const latest = { version: '1.5.0', notesUrl: 'https://example.test/notes/1.5.0' };
  const running = { current: '1.4.0', build: 'abc1234', builtAt: `${inventDay()}T10:00:00Z` };
  const notesUrl = 'https://example.test/notes/1.4.0';
  return {
    ...running,
    notesUrl,
    by: 'button',
    latest,
    guideUrl: 'https://example.test/guide',
    update: null,
    night: { locked: false, on: true, last: null },
    problem: null,
    ...over,
  };
}

/** The shared settings as the design system keeps them, every field set; `over` changes some of them. */
export function makeShared(over: Partial<SharedSettings> = {}): SharedSettings {
  return {
    blockedLimit: 3,
    horizonWeeks: 6,
    emptyMonths: 'show',
    hiddenProjects: [],
    emptyProjects: 'show',
    hiddenMoney: 'count',
    hiddenPeople: [],
    peopleOrder: [],
    priorities: { a: 90 },
    people: { p: { hours: 100 } },
    deadlines: {},
    loadUnder: 70,
    loadOver: 100,
    labelW: null,
    colW: {},
    rail: false,
    summary: true,
    hoursMissing: 50,
    chainRoot: 'requirement',
    newWork: 'line',
    clientHours: 'hide',
    chainWarn: 3,
    digest: 'off',
    weekends: 'show',
    jiraSync: 'read',
    sideW: null,
    panes: {},
    boardFolded: { project: [], person: [], priority: [] },
    tz: null,
    boardCols: [],
    boardBacklog: false,
    boardSubs: false,
    depth: 'milestones',
    jiraRank: {},
    ...over,
  };
}

/** A new referral fee, not yet kept (no id), paid once for one client payment. */
export function fee(over: Partial<GanttCost> = {}): GanttCost {
  return {
    id: null,
    kind: 'fee',
    title: 'Referral fee',
    vendor: '',
    project: null,
    payments: [inventRecordId('PL')],
    amount: inventAmount(),
    currency: 'USD',
    billing: 'once',
    from: inventDay(),
    to: null,
    seats: null,
    owner: null,
    note: '',
    log: [],
    ...over,
  };
}

/** An invented person's email, or the workspace's email of somebody the test names. */
export function makeEmail(name?: string): string {
  return name === undefined ? inventPerson().email : `${name}@${PLAN.domain}`;
}

/** An entry of a payment's log: `by` (dev-1 unless named) received money at 10:00. */
export function makePaymentLogEntry(by: string = PLAN.member): PaymentLogEntry {
  return { at: `${inventDay()}T10:00`, by, action: 'receipt.add', summary: 'Received', comment: 'bank' };
}

/** A payment in euros for the launch of the plan's project, part of it received before its day by contract. */
export function makePayment(over: Partial<GanttPayment> = {}): GanttPayment {
  const [date, dueByContract] = inventDays();
  const part = inventAmount();
  return {
    id: inventRecordId('PL'),
    project: PLAN.project,
    title: 'Launch',
    epic: null,
    task: null,
    amount: part + inventAmount(),
    currency: 'EUR',
    dueByContract,
    termsDays: 10,
    invoices: [],
    received: [{ date, amount: part, rate: 1.07, rateSource: 'nbu' }],
    ...over,
  };
}
