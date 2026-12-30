// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The roles of a workspace over HTTP: `POST /api/workspace/roles` makes, changes, brings back or removes one.
 *
 * @remarks
 * The body is `role` and `change` (`action`, `seen`, `to`, `summary`, `comment`: `roleBodies.ts`); the answer is `role`
 * as it is after. Only where sign-in is set up, as the members are: 404 without it. The roles are read with the members
 * and with the session. The rights guard lets in who may do anything with the roles; what is done is judged by
 * `domain/changingRoles.ts`. A refusal is `error` and `kind`: 400 a malformed body or a kind, an act or a reach there is
 * not; 403 `right`, `of` the first thing its maker does not have; 409 `changed`, the role not as it was opened, `now`
 * null when there is none; 422 the `field` that is wrong, with `people` when people would be left with none. Nothing is
 * kept but by a 200.
 */
import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import { roleTold } from '../domain/rolesTold.ts';
import type { Bound, Ctx } from './answering.ts';
import { whereSignedIn } from './members.ts';
import { saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { roleSave } from './roleBodies.ts';
import { signedInPerson } from './signIn.ts';

/** One role made, changed, brought back or removed by the person signed in. */
function savedRole(c: Ctx): Promise<Response> {
  return saved(c, { name: 'role', what: 'change of a role', missing: 'role' }, async (text) => {
    const [asked, said] = roleSave(text);
    const making = { by: signedInPerson(c).email, asked, fresh: randomUUID };
    return roleTold(await servicesIn(c).team.changeRole(making, { ...said, agent: null }));
  });
}

/** The route of the roles. */
export function roleRoutes(app: Hono<Bound>): void {
  app.post('/api/workspace/roles', (c) => whereSignedIn(c, () => savedRole(c)));
}
