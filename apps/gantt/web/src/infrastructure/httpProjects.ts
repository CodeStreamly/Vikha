// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoints of the projects (`apps/gantt/server/src/interface/money.ts`) as the page's ProjectsStore. */
import type { GanttProject } from '@vikha/domain';
import type { ProjectsStore, WindowProject } from '../application/projects.ts';
import { answered, holds, jsonRequest, type Fetch } from './serverAnswer.ts';

/** What the endpoints answer: the project as kept, or why it was refused. */
interface Kept {
  project: Partial<GanttProject> & Pick<GanttProject, 'id'>;
  error?: string;
}

/** What the window says of the project: what it is called and, for one made in Vikha, its days. */
function saidOf({ name, code, formerNames, own, start, deadline }: WindowProject): object {
  return { name, code: code ?? null, formerNames, ...(own === true ? { start, deadline } : {}) };
}

/**
 * The projects over HTTP: posted whole with the change, a kept one over the length of the history it was opened with.
 *
 * @remarks
 * What was before the change is the server's to say, so the window's own `before` is not sent; a step put back is sent
 * as its place in the history alone.
 */
export function httpProjects(fetchFn: Fetch<'POST'>): ProjectsStore {
  const kept = async (path: string, body: object): Promise<Kept['project']> =>
    (await answered(await fetchFn(path, jsonRequest('POST', body)), holds<Kept>('project'))).project;
  return {
    add: (project, change) => kept('/api/projects', { project: saidOf(project), change }),
    rename: (id, project, { before: _before, step, ...change }) => {
      const asked = change.action === 'project.restore' ? { step } : { project: saidOf(project) };
      return kept(`/api/projects/${encodeURIComponent(id)}`, { ...asked, seen: project.log?.length ?? 0, change });
    },
  };
}
