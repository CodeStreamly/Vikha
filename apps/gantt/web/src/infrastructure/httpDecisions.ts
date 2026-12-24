// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoints of the problems' decisions (`apps/gantt/server/src/interface/decisions.ts`) as the page's DecisionsStore. */
import type { CheckDecision, Dismissal } from '@vikha/domain';
import type { DecisionsStore, MarkedItem } from '../application/ports.ts';
import { answered, jsonRequest, type Fetch } from './serverAnswer.ts';

/** What the endpoints answer: the decision as kept, or why it was refused. */
interface Kept {
  check: CheckDecision;
  problem: Dismissal;
  mark: MarkedItem;
  error?: string;
}

const hasCheck = (answer: Partial<Kept>): answer is Kept => answer.check !== undefined;
const hasProblem = (answer: Partial<Kept>): answer is Kept => answer.problem !== undefined;
const hasMark = (answer: Partial<Kept>): answer is Kept => answer.mark !== undefined;

/** The decisions over HTTP: each posted with its change, answered as kept. */
export function httpDecisions(fetchFn: Fetch<'POST'>): DecisionsStore {
  const sent = (path: string, body: object): ReturnType<typeof fetchFn> => fetchFn(path, jsonRequest('POST', body));
  return {
    check: async (check, change) =>
      (await answered(await sent('/api/problems/checks', { check, change }), hasCheck)).check,
    problem: async (problem, change) =>
      (await answered(await sent('/api/problems', { problem, change }), hasProblem)).problem,
    mark: async (mark, change) => (await answered(await sent('/api/problems/marks', { mark, change }), hasMark)).mark,
  };
}
