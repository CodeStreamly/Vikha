// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoints of the projects (`apps/gantt/server/src/interface/{money,trackerCheck}.ts`) as the page's ProjectsStore. */
import type { GanttProject, TrackerListed } from '@vikha/domain';
import type { ProjectsStore, WindowProject } from '../application/projects.ts';
import {
  answered,
  failureOf,
  fieldOf,
  holds,
  jsonRequest,
  listUnder,
  readRequest,
  textOf,
  type Fetch,
} from './serverAnswer.ts';
import { workRefusalOf } from './workAnswer.ts';

/** What the endpoints answer: the project as kept, or why it was refused. */
interface Kept {
  project: Partial<GanttProject> & Pick<GanttProject, 'id'>;
  error?: string;
}

/** Where a project's changes are posted. */
const pathOf = (id: string): string => `/api/projects/${encodeURIComponent(id)}`;

/** What the window says of the project: what it is called and, for one made in Vikha, its days. */
function saidOf({ name, code, formerNames, own, start, deadline }: WindowProject): object {
  return { name, code: code ?? null, formerNames, ...(own === true ? { start, deadline } : {}) };
}

/** What the window says of a new project: the same and, for one made of the tracker's, that one's key alone. */
function newOf(project: WindowProject): object {
  return {
    ...saidOf(project),
    ...(project.own === true ? {} : { tracker: { key: project.trackerProject?.key } }),
  };
}

/** Whether the value is a project of the tracker as the endpoint lists one: called so, by this key, taken or not. */
function isListed(value: unknown): boolean {
  const isCalled = textOf(value, 'key') !== null && textOf(value, 'name') !== null;
  return isCalled && typeof fieldOf(value, 'taken') === 'boolean';
}

/** The tracker's projects as the endpoint answers them, or why they were refused. */
interface Offered extends TrackerListed {
  error?: string;
}

/** Whether the answer names the account and lists its projects. */
function isOffered(answer: Partial<Offered>): answer is Offered {
  return textOf(answer, 'account') !== null && listUnder(answer, 'projects')?.every(isListed) === true;
}

/**
 * The projects over HTTP: posted whole with the change, a kept one over the length of the history it was opened with.
 *
 * @remarks
 * What was before the change is the server's to say, so the window's own `before` is not sent; a step put back is sent
 * as its place in the history alone. The priorities a project works with are posted apart, over the choice it had.
 */
export function httpProjects(fetchFn: Fetch<'GET' | 'POST'>): ProjectsStore {
  const kept = async (path: string, body: object, refusalOf = failureOf): Promise<Kept['project']> =>
    (await answered(await fetchFn(path, jsonRequest('POST', body)), holds<Kept>('project'), refusalOf)).project;
  return {
    offered: async (signal) => {
      const { account, projects } = await answered(
        await fetchFn('/api/tracker/projects', { ...readRequest('GET'), signal }),
        isOffered,
      );
      return { account, projects };
    },
    add: (project, change) => kept('/api/projects', { project: newOf(project), change }),
    rename: (id, project, { before: _before, step, ...change }) => {
      const asked = change.action === 'project.restore' ? { step } : { project: saidOf(project) };
      return kept(pathOf(id), { ...asked, seen: project.log?.length ?? 0, change });
    },
    give: (id, { action, priorities, seen, moves }, { by, comment, summary }) => {
      const change = { action, by, comment, summary };
      return kept(pathOf(id), { project: { priorities }, seen, moves, change }, workRefusalOf);
    },
  };
}
