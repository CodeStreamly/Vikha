// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The lists the workspace's tasks stand in over HTTP: `POST /api/workspace/work` with `{"change": {...}, "comment"}`
 * changes one of them, and answers `{"work": {"statuses", "types", "priorities", "priority"}}`.
 *
 * @remarks
 * The answer is the lists after the change; they are read with the plan (`work`). The change is `work.add`, `work.edit`
 * or `work.remove` in the list `statuses` or `types` (`workBodies.ts`), or `priority.add`, `priority.edit`,
 * `priority.move` or `priority.remove` (`priorityBodies.ts`). An edit and a removal carry the entry as the page read it
 * (`was`), so they are never made over somebody else's change of it: 409 `{"error", "conflict", "now"}` then. 409
 * `{"error", "kind": "changed"}` when the order, or the tasks told, are others now, or the change names an entry that is
 * no more. A removal carries the keys of the tasks the person was shown (`seen`), with what some of them get in place of
 * what all do (`each`): 422 `{"error", "kind": "lacks", "keys"}` with all the tasks there is no place for it. 400 a malformed body, 401 nobody signed in or entered, 403
 * `{"error", "kind": "elsewhere"}` one who may not edit the workspace's settings or does not see everything that stands
 * in the lists, 422 `{"error", "field", "kind", "type"}` a change the lists could not be worked by after
 * (`domain/changingWork.ts`), 422 `{"error", "field", "kind"}` or `{"error", "kind", "n"}` one the priorities could not
 * (`domain/priorityRefusals.ts`), and 422 `{"error"}` no workspace. Nothing is kept but by a 200.
 */
import type { Hono } from 'hono';
import { changePriorities } from '../application/priorities.ts';
import { changeWork } from '../application/work.ts';
import { MAX_REMOVAL } from './answerBodies.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { changedBy } from './listAuthors.ts';
import { saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { rightsIn } from './rights.ts';
import { askingPerson } from './signIn.ts';
import { workSave } from './workBodies.ts';

/** One of the lists changed by the person the request comes from. */
function savedWork(c: Ctx): Promise<Response> | Response {
  const services = servicesIn(c);
  const person = askingPerson(c, services);
  if (person === null) return json(c, 401, { error: 'Enter first' });
  const said = { what: 'change of the statuses, types and priorities', missing: 'entry' };
  const saving = { name: 'work', ...said, limit: MAX_REMOVAL } as const;
  return saved(c, saving, async (text) => {
    const { change, comment } = workSave(text);
    const signed = await changedBy(services, person, { by: person.email, comment, action: change.action });
    const changer = { ...signed, rights: rightsIn(c) };
    return 'list' in change ? changeWork(services, change, changer) : changePriorities(services, change, changer);
  });
}

/** The route of the statuses and types. */
export function workRoutes(app: Hono<Bound>): void {
  app.post('/api/workspace/work', (c) => savedWork(c));
}
