// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rights every closed route needs: the person the session names is found in the workspace, and a route of an area
 * they may not reach answers 403.
 *
 * @remarks
 * Runs after the session guard. A person not in the workspace (a stranger, invited and not in yet, or one who left)
 * gets 403 on every closed route; so does a person entered by name on a copy without sign-in, each name a person of
 * its own (#379). A request of such a copy that names nobody is its owner's, as before people signed in. The routes read the access found here (`accessIn`); the plan goes out narrowed
 * to it (`domain/seen.ts`). Anyone in the workspace may allow an AI client: its grant carries them, and its agent
 * reads with their access (`agentReach.ts`).
 */
import {
  accessOf,
  canDo,
  mayNameProjects,
  ROLE_TEMPLATES,
  type Access,
  type AccessArea,
  type AccessRole,
} from '@vikha/domain';
import type { Asker } from '../application/author.ts';
import type { Hono, MiddlewareHandler } from 'hono';
import { json, keptBy, type Bound, type Ctx } from './answering.ts';
import { askingPerson } from './signIn.ts';
import type { Services } from './services.ts';
import { signInOf } from './signIns.ts';
import { servicesIn } from './requestWorkspace.ts';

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
  { method: 'GET', path: /^\/api\/changes$/, area: 'chart', level: 'view' },
  { method: 'GET', path: /^\/api\/people\//, area: 'chart', level: 'view' },
  { method: 'GET', path: /^\/api\/export$/, area: 'chart', level: 'view' },
  { method: 'POST', path: /^\/api\/refresh$/, area: 'chart', level: 'view' },
  { method: 'POST', path: /^\/api\/problems(\/checks)?$/, area: 'chart', level: 'view' },
  { method: 'POST', path: /^\/api\/problems\/marks$/, area: 'chart', level: 'edit' },
  { method: 'POST', path: /^\/api\/time-off$/, area: 'chart', level: 'view' },
  { method: 'POST', path: /^\/api\/people\/[^/]+\/card$/, area: 'people', level: 'edit' },
  { method: 'PUT', path: /^\/api\/notes$/, area: 'people', level: 'view' },
  { method: 'PUT', path: /^\/api\/settings$/, area: 'settings', level: 'edit' },
  { method: 'GET', path: /^\/api\/workspace$/, area: 'settings', level: 'view' },
  { method: 'PUT', path: /^\/api\/workspace$/, area: 'settings', level: 'edit' },
  { method: '*', path: /^\/api\/workspace\/calendar$/, area: 'settings', level: 'edit' },
  { method: 'GET', path: /^\/api\/rates$/, area: 'money', level: 'view' },
  { method: 'POST', path: /^\/api\/(payments\/|costs$)/, area: 'money', level: 'edit' },
  { method: 'POST', path: /^\/api\/updates(\/check)?$/, area: 'settings', level: 'edit' },
  { method: 'PUT', path: /^\/api\/updates\/channel$/, area: 'settings', level: 'edit' },
  { method: '*', path: /^\/api\/connections(\/|$)/, area: 'settings', level: 'edit' },
  { method: 'GET', path: /^\/api\/members$/, area: 'people', level: 'view' },
  { method: 'PUT', path: /^\/api\/members$/, area: 'people', level: 'edit' },
  { method: 'POST', path: /^\/api\/invitations$/, area: 'people', level: 'edit' },
];

/** The answer to a person who is not in the workspace. */
const NOT_IN = 'You are not in this workspace';

/** What the request needs, by its method and its path as the router matches it. */
function needOf(c: Ctx): Need | undefined {
  return NEEDS.find((need) => (need.method === '*' || need.method === c.req.method) && need.path.test(c.req.path));
}

/** The person's member found, their access kept for the routes, and a route they may not reach refused. */
function rightsGuard(): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const person = c.get('signedIn');
    if (person === undefined) return next();
    const member = await servicesIn(c).team.memberOf(person.email);
    if (member?.state !== 'active') return json(c, 403, { error: NOT_IN });
    const need = needOf(c);
    if (need !== undefined && !canDo(member, need.area, need.level)) {
      return json(c, 403, { error: `You may not ${need.level} the ${need.area} of this workspace` });
    }
    c.set('access', accessOf(member));
    c.set('role', member.role);
    return next();
  };
}

/** Whether a request of a copy without sign-in names nobody: it is the owner's. */
function isOfNobody(c: Ctx, services: Services): boolean {
  return services.signIn === null && c.get('signedIn') === undefined;
}

/**
 * The access of the person the request comes from: the one the guard found, or the owner's where a request of a copy
 * without sign-in names nobody.
 *
 * @throws Error when sign-in is set up and the guard did not run before the route: a closed route needs it.
 */
export function accessIn(c: Ctx, services: Services): Access {
  return isOfNobody(c, services) ? ROLE_TEMPLATES.owner : keptBy(c, 'access', 'the rights guard');
}

/**
 * The role of the person the request comes from, found and missed as their access is ({@link accessIn}).
 *
 * @throws Error as {@link accessIn}.
 */
export function roleOfAsker(c: Ctx, services: Services): AccessRole {
  return isOfNobody(c, services) ? 'owner' : keptBy(c, 'role', 'the rights guard');
}

/** A change of what a project is called, by one who may not make it: refused, saying why. */
export class NamingRefusedError extends Error {}

/**
 * The access of the person the request comes from, who may change what the projects they see are called.
 *
 * @throws NamingRefusedError with this reason when they may not.
 */
export function namingAccessIn(
  c: Ctx,
  services: Services,
  reason = 'You may not change what the projects are called',
): Access {
  const access = accessIn(c, services);
  if (!mayNameProjects(access)) throw new NamingRefusedError(reason);
  return access;
}

/** Whom the request asks for: their access, and the email they are known by (null: the copy's owner). */
export function askerIn(c: Ctx, services: Services): Asker {
  return { access: accessIn(c, services), email: askingPerson(c, services)?.email ?? null };
}

/**
 * The access the person has at this moment, for an answer that goes on after the guard; null once the guard would
 * refuse them the route, which has a need of its own, or sign-in was set up or taken away since the request came.
 *
 * @security an open stream - a person who left, or lost the area the route needs, or came in by a door since closed,
 * is sent nothing more
 */
export async function accessNow(c: Ctx, services: Services): Promise<Access | null> {
  if ((signInOf(c) === null) !== (services.signIn === null)) return null;
  const person = c.get('signedIn');
  if (person === undefined) return accessIn(c, services);
  const member = await services.team.memberOf(person.email);
  const need = needOf(c);
  const isAllowed = member !== null && need !== undefined && canDo(member, need.area, need.level);
  return isAllowed ? accessOf(member) : null;
}

/**
 * The rights guard on every request; it lets through a request that names nobody: one nobody signed in for, and on a
 * copy without sign-in one nobody entered by name.
 */
export function rightsRoutes(app: Hono<Bound>): void {
  app.use(rightsGuard());
}
