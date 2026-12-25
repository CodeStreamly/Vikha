// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data and fakes, all invented: no client data.
 */
import type { GanttCost, GanttPayment, PaymentLogEntry } from '../../design-system/index.d.ts';
import type { ErrorReporter, ReportContext, PlanSource, PulledPlan, SharedSettings } from '../src/application/ports.ts';
import type { ServerPlan } from '../src/domain/plan.ts';
import type { PlanSync, ServerUpdates } from '@vikha/domain';

/** A plan with these task keys and nothing else on it, as the server sends it. */
export function plan(items: string[] = ['DEMO-1', 'DEMO-2']): ServerPlan {
  return {
    today: '2026-12-03',
    asOf: '2026-12-03T19:40',
    paymentsAsOf: '2026-12-03T19:41',
    historyStart: '2026-11-09',
    jiraBase: 'https://example.atlassian.net/browse/',
    people: [],
    timeOff: [],
    projects: [],
    items: items.map((key) => ({
      key,
      type: 'task',
      title: key,
      project: 'p1',
      parent: null,
      epic: null,
      start: null,
      due: null,
      status: 'To Do',
      cat: 'todo',
      assignee: null,
      estimate: null,
      spent: null,
      blocks: [],
      created: '2026-11-09',
      closed: null,
      history: [],
    })),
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
  const running = { current: '1.4.0', build: 'abc1234', builtAt: '2026-12-01T10:00:00Z' };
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
    payments: ['PL-1'],
    amount: 300,
    currency: 'USD',
    billing: 'once',
    from: '2026-02-01',
    to: null,
    seats: null,
    owner: null,
    note: '',
    log: [],
    ...over,
  };
}

/** An invented email at Acme: `dana@acme.example` by default. */
export function makeEmail(name = 'dana'): string {
  return `${name}@acme.example`;
}

/** An entry of a payment's log: `by` (dev-1 unless named) received money at 10:00 on 3 Dec 2026. */
export function makePaymentLogEntry(by = 'dev-1'): PaymentLogEntry {
  return { at: '2026-12-03T10:00', by, action: 'receipt.add', summary: 'Received', comment: 'bank' };
}

/** A payment of 1,000 EUR for the launch of project acme, due by contract on 28 Dec 2026, 200 EUR of it received. */
export function makePayment(over: Partial<GanttPayment> = {}): GanttPayment {
  return {
    id: 'PL-1',
    project: 'acme',
    title: 'Launch',
    epic: null,
    task: null,
    amount: 1000,
    currency: 'EUR',
    dueByContract: '2026-12-28',
    termsDays: 10,
    invoices: [],
    received: [{ date: '2026-12-02', amount: 200, rate: 1.07, rateSource: 'nbu' }],
    ...over,
  };
}
