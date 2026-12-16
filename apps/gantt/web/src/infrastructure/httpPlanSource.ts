// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server (`apps/gantt/server/src/interface/http.ts`) as the page's PlanSource.
 */
import type { PlanSource } from '../application/ports.ts';
import type { ServerPlan } from '../domain/plan.ts';
import { answered } from './serverAnswer.ts';
import type { Reply } from './serverAnswer.ts';

type Fetch = (input: string, init: { method: 'GET' | 'POST'; headers: Record<string, string> }) => Promise<Reply>;

/** The plan as the server sends it: the address of a task is `taskUrlBase` there, `jiraBase` in the design system. */
type WirePlan = Omit<ServerPlan, 'jiraBase'> & { taskUrlBase: string };

interface Answer {
  plan: WirePlan;
  error?: string;
}

const hasPlan = (answer: Partial<Answer>): answer is Answer => answer.plan !== undefined;

async function call(fetchFn: Fetch, method: 'GET' | 'POST', path: string): Promise<ServerPlan> {
  const { plan } = await answered(await fetchFn(path, { method, headers: { Accept: 'application/json' } }), hasPlan);
  const { taskUrlBase, ...rest } = plan;
  return { ...rest, jiraBase: taskUrlBase };
}

/** The server's plan over HTTP: POST /api/refresh pulls the tasks, GET /api/plan returns the last plan. */
export function httpPlanSource(fetchFn: Fetch): PlanSource {
  return {
    refresh: () => call(fetchFn, 'POST', '/api/refresh'),
    last: () => call(fetchFn, 'GET', '/api/plan'),
  };
}
