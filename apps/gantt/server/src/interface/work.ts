// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types of the workspace's tasks over HTTP: `POST /api/workspace/work` with
 * `{"change": {...}, "comment"}` adds, changes or removes one, and answers `{"work": {"statuses", "types"}}`.
 *
 * @remarks
 * The answer is the lists after the change; they are read with the plan (`work`). The change is `work.add`, `work.edit` or `work.remove` in the list `statuses` or `types` (`workBodies.ts`). An edit
 * and a removal carry the entry as the page read it (`was`), so they are never made over somebody else's change of it:
 * 409 then, and when the change names a status or a type that is no more. 400 a malformed body, 401 nobody signed in or
 * entered, 403 one who may not edit the workspace's settings or does not see every project, 422
 * `{"error", "field", "kind", "type"}` a change the lists could not be worked by after (`domain/changingWork.ts`), and
 * 422 `{"error"}` no workspace. Nothing is kept but by a 200.
 */
import type { Hono } from 'hono';
import { personOf } from '../application/author.ts';
import { heldClock } from '../application/copyParts.ts';
import { changeWork } from '../application/work.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { accessIn } from './rights.ts';
import { askingPerson } from './signIn.ts';
import { workSave } from './workBodies.ts';

/** One status or type added, changed or removed by the person the request comes from. */
function savedWork(c: Ctx): Promise<Response> | Response {
  const services = servicesIn(c);
  const person = askingPerson(c, services);
  if (person === null) return json(c, 401, { error: 'Enter first' });
  const saving = { name: 'work', what: 'change of the statuses and types', missing: 'status or type' } as const;
  return saved(c, saving, async (text) => {
    const { change, comment } = workSave(text);
    const { projects } = accessIn(c, services);
    const moving = {
      by: await personOf(services.workspace, person.email),
      at: heldClock(services.workspace).minute(),
    };
    return changeWork(services, change, { projects, by: person.email, comment, moving });
  });
}

/** The route of the statuses and types. */
export function workRoutes(app: Hono<Bound>): void {
  app.post('/api/workspace/work', (c) => savedWork(c));
}
