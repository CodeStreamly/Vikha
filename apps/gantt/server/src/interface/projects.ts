// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects over HTTP: `POST /api/projects` makes one, `POST /api/projects/<id>` changes what one is called and an
 * own one's days, or gives it the workspace's priorities it works with; each answers `{"project": {...}}`.
 *
 * @remarks
 * A project given its priorities is answered as the plan shows it from then on, without `priorities` when it works with
 * all of them. It is refused with 403 to one who may not change its plan, everybody's tasks of it and its issues, 422
 * `{"error", "field", "kind"}` for a choice of none or a note too long, 422 `{"error"}` for a project a tracker keeps,
 * 409 `{"error", "kind": "changed"}` when what it had, or the tasks told, are others now, and 422
 * `{"error", "kind": "lacks", "keys"}` with every task whose own answer the project is not to work with.
 *
 * @security whoever makes or names a project, or gives it its priorities - refused before what they sent is read when
 * they may not
 */
import type { Hono } from 'hono';
import { givePriorities } from '../application/priorities.ts';
import type { Services } from './services.ts';
import { MAX_REMOVAL } from './answerBodies.ts';
import type { Bound, Ctx } from './answering.ts';
import { changedBy } from './listAuthors.ts';
import { authored, saved } from './money.ts';
import { projectAdd, projectSave, type PrioritiesSave } from './projectBodies.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn, makerAgain, makerIn, namingRightsIn, saverIn } from './rights.ts';
import { askingPerson } from './signIn.ts';

/** The project given its priorities by the person the request comes from. */
async function given(c: Ctx, project: string, { given: asked, change }: PrioritiesSave): Promise<unknown> {
  const services = servicesIn(c);
  const signed = await changedBy(services, askingPerson(c, services), { ...change, isSelfTold: true });
  const giver = { ...signed, ...saverIn(c), reader: askerIn(c, services) };
  return givePriorities(services, { project, asked: () => asked }, giver);
}

/** What a project is called, or the priorities it works with, kept, recorded by the person the request comes from. */
function savedProject(c: Ctx, services: Services, id: string): Promise<Response> {
  const saving = { name: 'project', what: 'project change', limit: MAX_REMOVAL } as const;
  return saved(c, saving, async (text) => {
    namingRightsIn(c);
    const opened = { id, ...saverIn(c) };
    const save = projectSave(text);
    if ('given' in save) return given(c, id, save);
    const { seen, asked, change } = save;
    return services.projects.change({ ...opened, seen }, asked, await authored(c, services, change));
  });
}

/** A project made in Vikha or of the tracker's, recorded by the person the request comes from, who sees it from now on. */
function madeProject(c: Ctx, services: Services): Promise<Response> {
  const saving = { name: 'project', what: 'new project' } as const;
  return saved(c, saving, async (text) => {
    const maker = makerIn(c, services);
    const { project, change } = projectAdd(text);
    const recorded = await authored(c, services, change);
    return 'key' in project
      ? services.trackerProjects.pick(() => makerAgain(c, services), project, recorded)
      : services.projects.add(maker, project, recorded);
  });
}

/** The routes of the projects. */
export function projectRoutes(app: Hono<Bound>): void {
  app.post('/api/projects/:id{[a-z0-9]+}', (c) => savedProject(c, servicesIn(c), c.req.param('id')));
  app.post('/api/projects', (c) => madeProject(c, servicesIn(c)));
}
