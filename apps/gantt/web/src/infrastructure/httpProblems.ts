// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where problems go at the local server (`GET /api/workspace/problems`, `apps/gantt/server/src/interface/workspace.ts`)
 * as the page's ProblemsSource.
 *
 * @remarks
 * The answer is the choice itself, `{"to": ...}` with its address; one the page cannot read is refused, never guessed.
 */
import type { WorkspaceProblems } from '@vikha/domain';
import type { ProblemsSource } from '../application/problems.ts';
import { answered, readRequest, type Fetch } from './serverAnswer.ts';
import { problemsOf } from './workspaceAnswer.ts';

/** The server's answer: the choice, or its reason for refusing. */
interface ProblemsAnswer {
  error?: string;
}

/** GET reads where problems go. */
export function httpProblems(fetchFn: Fetch<'GET'>): ProblemsSource {
  return {
    read: async () => {
      let problems: WorkspaceProblems = { to: 'off' };
      const isReadable = (answer: ProblemsAnswer): answer is ProblemsAnswer => {
        const read = problemsOf(answer);
        problems = read ?? problems;
        return read !== null;
      };
      await answered(await fetchFn('/api/workspace/problems', readRequest('GET')), isReadable);
      return problems;
    },
  };
}
