// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server (`apps/gantt/server/src/interface/http.ts`) as the page's PlanSource.
 */
import type { PlanSource, PulledPlan } from '../application/ports.ts';
import type { PlanProblems } from '../domain/plan.ts';
import { paymentOf, type WirePayment } from './paymentAnswer.ts';
import { answered, readRequest } from './serverAnswer.ts';
import type { Reply } from './serverAnswer.ts';

type Fetch = (input: string, init: { method: 'GET' | 'POST'; headers: Record<string, string> }) => Promise<Reply>;

/** The plan as the server sends it: the address of a task is `taskUrlBase` there, `jiraBase` in the design system. */
type WirePlan = Omit<PulledPlan, 'jiraBase' | 'payments' | 'problems'> & {
  taskUrlBase: string;
  payments?: readonly WirePayment[];
};

interface Answer extends PlanProblems {
  plan: WirePlan;
  error?: string;
}

const hasPlan = (answer: Partial<Answer>): answer is Answer =>
  answer.plan !== undefined && answer.problems !== undefined;

async function call(fetchFn: Fetch, method: 'GET' | 'POST', path: string): Promise<PulledPlan> {
  const { plan, problems } = await answered(await fetchFn(path, readRequest(method)), hasPlan);
  const { taskUrlBase, payments, ...rest } = plan;
  const paid = payments === undefined ? {} : { payments: payments.map(paymentOf) };
  return { ...rest, ...paid, jiraBase: taskUrlBase, problems };
}

/** The server's plan over HTTP: POST /api/refresh pulls the tasks, GET /api/plan returns the last plan. */
export function httpPlanSource(fetchFn: Fetch): PlanSource {
  return {
    refresh: () => call(fetchFn, 'POST', '/api/refresh'),
    last: () => call(fetchFn, 'GET', '/api/plan'),
  };
}
