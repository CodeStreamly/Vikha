// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha, over HTTP (#28): `POST /api/tasks` makes one, `POST /api/tasks/<key>` changes the fields it
 * names, `POST /api/tasks/<key>/comments` keeps a comment; each answers the task as whoever saved it sees it.
 *
 * @remarks
 * A key is one the task has or had. Answers: 200 `{"task": ...}`, 400 a malformed body, 403 a milestone from one who
 * may not change the plan and any other task from one who may not change the tasks, 404 a task or a project they do not
 * see, 409 a field changed since it was read, with the task as it is now, 422 a field that may not be so, by its name
 * and a fixed kind. Nothing is kept but by a 200.
 *
 * @security every save - its author is the person the server knows the request by, never one the body names
 */
import type { Hono } from 'hono';
import { viewerOf } from '../application/author.ts';
import type { TaskAsker } from '../application/ownTasks.ts';
import type { Bound, Ctx } from './answering.ts';
import { saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn } from './rights.ts';
import type { Services } from './services.ts';
import { commentAdd, taskAdd, taskChange } from './taskBodies.ts';

/** What a task is called in its answer and its refusals. */
const TASK = { name: 'task', what: 'task', missing: 'task or project' } as const;

/** Who asks, as they see the plan and as it names them. */
async function taskAsker(c: Ctx, services: Services): Promise<TaskAsker> {
  const viewer = await viewerOf(services.workspace, askerIn(c, services));
  return { viewer, by: viewer.rights.person };
}

/** Save what the body says through the tasks of the workspace the request is served from. */
function saving<Body>(
  c: Ctx,
  read: (text: string) => Body,
  save: (tasks: Services['tasks'], asker: TaskAsker, body: Body) => Promise<unknown>,
): Promise<Response> {
  const services = servicesIn(c);
  return saved(c, TASK, async (text) => save(services.tasks, await taskAsker(c, services), read(text)));
}

/** The routes of the tasks kept in Vikha. */
export function taskRoutes(app: Hono<Bound>): void {
  app.post('/api/tasks', (c) => saving(c, taskAdd, (tasks, asker, body) => tasks.add(asker, body)));
  app.post('/api/tasks/:key', (c) =>
    saving(c, taskChange, (tasks, asker, body) => tasks.change(asker, c.req.param('key'), body)),
  );
  app.post('/api/tasks/:key/comments', (c) =>
    saving(c, commentAdd, (tasks, asker, body) => tasks.comment(asker, c.req.param('key'), body)),
  );
}
