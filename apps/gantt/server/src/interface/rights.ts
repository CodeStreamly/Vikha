// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rights every closed route needs: the person the session names is found in the workspace, and a route of an area
 * they may not reach answers 403.
 *
 * @remarks
 * Runs after the session guard. A person not in the workspace (a stranger, invited and not in yet, or one who left)
 * gets 403 on every closed route. A copy without sign-in has no session: whoever opens it on its own host names is its
 * owner, as before people signed in. The routes read the access found here (`accessIn`); the plan goes out narrowed
 * to it (`domain/seen.ts`).
 *
 * @knownIssue security - an AI client's grant does not record who allowed it, so its agent reads the whole
 * workspace; only one who may edit the settings allows a client until a grant carries that person's access (#296)
 */
import { accessOf, canDo, ROLE_TEMPLATES, type Access, type AccessArea } from '@vikha/domain';
import type { Hono, MiddlewareHandler } from 'hono';
import { json, type Bound, type Ctx } from './answering.ts';
import type { Services } from './services.ts';

/** A route's need: its method, its path, and the area and level it takes. */
interface Need {
  readonly method: string;
  readonly path: RegExp;
  readonly area: AccessArea;
  readonly level: 'view' | 'edit';
}

/** What each route needs; a closed route not named here needs only to be in the workspace. */
const NEEDS: readonly Need[] = [
  { method: 'GET', path: /^\/api\/plan$/, area: 'chart', level: 'view' },
  { method: 'POST', path: /^\/api\/refresh$/, area: 'chart', level: 'view' },
  { method: 'PUT', path: /^\/api\/settings$/, area: 'settings', level: 'edit' },
  { method: 'GET', path: /^\/api\/workspace$/, area: 'settings', level: 'view' },
  { method: 'PUT', path: /^\/api\/workspace$/, area: 'settings', level: 'edit' },
  { method: 'GET', path: /^\/api\/rates$/, area: 'money', level: 'view' },
  { method: 'POST', path: /^\/api\/(payments\/|costs$)/, area: 'money', level: 'edit' },
  { method: 'POST', path: /^\/api\/updates(\/check)?$/, area: 'settings', level: 'edit' },
  { method: '*', path: /^\/api\/connections(\/|$)/, area: 'settings', level: 'edit' },
  { method: '*', path: /^\/mcp\/consent$/, area: 'settings', level: 'edit' },
  { method: 'GET', path: /^\/api\/members$/, area: 'people', level: 'view' },
  { method: 'PUT', path: /^\/api\/members$/, area: 'people', level: 'edit' },
];

/** The answer to a person who is not in the workspace. */
const NOT_IN = 'You are not in this workspace';

/** What the request needs, by its method and its path as the router matches it. */
function needOf(c: Ctx): Need | undefined {
  return NEEDS.find((need) => (need.method === '*' || need.method === c.req.method) && need.path.test(c.req.path));
}

/** The person's member found, their access kept for the routes, and a route they may not reach refused. */
function rightsGuard(services: Services): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const person = c.get('signedIn');
    if (person === undefined) return next();
    const member = await services.team.memberOf(person.email);
    if (member?.state !== 'active') return json(c, 403, { error: NOT_IN });
    const need = needOf(c);
    if (need !== undefined && !canDo(member, need.area, need.level)) {
      return json(c, 403, { error: `You may not ${need.level} the ${need.area} of this workspace` });
    }
    c.set('access', accessOf(member));
    return next();
  };
}

/**
 * The access of the person the request comes from: the one the guard found, or the owner's where nobody signs in.
 *
 * @throws Error when sign-in is set up and the guard did not run before the route: a closed route needs it.
 */
export function accessIn(c: Ctx, services: Services): Access {
  if (services.signIn === null) return ROLE_TEMPLATES.owner;
  const access = c.get('access');
  if (access === undefined) throw new Error(`${c.req.path} is not behind the rights guard`);
  return access;
}

/** The rights guard on every request; it lets through a request nobody signed in for, as a copy without sign-in has. */
export function rightsRoutes(app: Hono<Bound>, services: Services): void {
  app.use(rightsGuard(services));
}
