// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoint of a project's names (`apps/gantt/server/src/interface/money.ts`) as the page's ProjectsStore. */
import type { GanttProject } from '@vikha/domain';
import type { ProjectsStore } from '../application/projects.ts';
import { answered, holds, jsonRequest, type Fetch } from './serverAnswer.ts';

/** What the endpoint answers: the project as kept, or why it was refused. */
interface Kept {
  project: Partial<GanttProject>;
  error?: string;
}

/**
 * The projects' names over HTTP: posted whole with the change, over the length of the history they were opened with.
 *
 * @remarks
 * What was before the change is the server's to say, so the window's own `before` is not sent; a step put back is sent
 * as its place in the history alone.
 */
export function httpProjects(fetchFn: Fetch<'POST'>): ProjectsStore {
  return {
    rename: async (id, { name, code, formerNames, log = [] }, { before: _before, step, ...change }) => {
      const asked =
        change.action === 'project.restore' ? { step } : { project: { name, code: code ?? null, formerNames } };
      const sent = jsonRequest('POST', { ...asked, seen: log.length, change });
      return (await answered(await fetchFn(`/api/projects/${encodeURIComponent(id)}`, sent), holds<Kept>('project')))
        .project;
    },
  };
}
