// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha, over HTTP (#28): `POST /api/tasks` makes one, `POST /api/tasks/<key>` changes the fields it
 * names, `POST /api/tasks/<key>/comments` keeps a comment, each answered with the task as whoever saved it sees it;
 * `POST /api/task-links` links two of them and `POST /api/task-links/<id>` takes a link away or puts it back, each answered
 * with the link and both its tasks.
 *
 * @remarks
 * A key is one the task has or had. Answers: 200 `{"task": ...}`, 400 a malformed body, 403 a milestone from one who
 * may not change the plan and any other task from one who may not change the tasks, 404 a task or a project they do not
 * see, 409 a field changed since it was read, with the task as it is now, 422 a field that may not be so, by its name
 * and a fixed kind. A save that says what to do with the links of its task answers with what was done in `linked`. A link
 * refused, alone or with a task, is answered by its kind: 404 `gone`, 403 `forbidden`, 409 `twice` with the link there is,
 * 422 any other, a circle with the keys of its tasks. Nothing is kept but by a 200; one who sees the task no more by the
 * time its save is answered is told 403 or 404 of one kept.
 *
 * @security every save - its author is the person the server knows the request by, never one the body names; its answer
 *   goes by the place they hold once the plan has come for it
 */
import type { Hono } from 'hono';
import { viewerOf } from '../application/author.ts';
import type { TaskAsker, TaskKept } from '../application/ownTasks.ts';
import type { LinkKept, TaskLinksService } from '../application/taskLinks.ts';
import type { Viewer } from '../domain/seen.ts';
import type { Bound, Ctx } from './answering.ts';
import { saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerAgain, saverIn } from './rights.ts';
import type { Services } from './services.ts';
import { commentAdd, linkAdd, linkChange, taskAdd, taskChange } from './taskBodies.ts';

/** What a task is called in its answer and its refusals; the answer says what the save did with its links beside it. */
const TASK = { name: 'task', what: 'task', missing: 'task or project', isWhole: true } as const;

/** What a link is called in them; the answer says both of its tasks beside it. */
const LINK = { name: 'link', what: 'link', isWhole: true } as const;

/** Who asks, as they see the plan and as it names them. */
async function taskAsker(c: Ctx, services: Services): Promise<TaskAsker> {
  const asker = saverIn(c);
  const viewer = await viewerOf(services.workspace, asker);
  const again = async (): Promise<Viewer> => viewerOf(services.workspace, await askerAgain(c, services));
  return { viewer, by: viewer.rights.person, heldStill: asker.heldStill, again };
}

/** Save what the body says through the tasks of the workspace the request is served from. */
function saving<Body>(
  c: Ctx,
  read: (text: string) => Body,
  save: (tasks: Services['tasks'], asker: TaskAsker, body: Body) => Promise<TaskKept>,
): Promise<Response> {
  const services = servicesIn(c);
  return saved(c, TASK, async (text) => {
    const { item: task, linked } = await save(services.tasks, await taskAsker(c, services), read(text));
    return { task, linked };
  });
}

/** Do what the body says with a link of the workspace the request is served from. */
function linking<Body>(
  c: Ctx,
  read: (text: string) => Body,
  save: (links: TaskLinksService, asker: TaskAsker, body: Body) => Promise<LinkKept>,
): Promise<Response> {
  const services = servicesIn(c);
  return saved(c, LINK, async (text) => save(services.tasks.links, await taskAsker(c, services), read(text)));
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
  app.post('/api/task-links', (c) => linking(c, linkAdd, (links, asker, body) => links.add(asker, body)));
  app.post('/api/task-links/:id', (c) =>
    linking(c, linkChange, (links: TaskLinksService, asker, body) => links.change(asker, c.req.param('id'), body)),
  );
}
