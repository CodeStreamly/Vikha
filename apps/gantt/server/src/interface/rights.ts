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
 * to it (`domain/seen.ts`). Anyone in the workspace but one whose role there is
 * `client` may allow an AI client: its grant carries them, and its agent
 * reads with their access (`agentReach.ts`); the routes of the connected clients narrow them to the person's own
 * (`clientsHere.ts`).
 *
 * A route that changes what the whole copy shares (`copys`) needs its right in the workspace the person is in on the
 * copy's own machine; on a server it needs the copy's owner (`domain/copyOwner.ts`), judged in the copy's first
 * workspace: everybody else is told whose it is.
 */
import {
  accessOf,
  canDo,
  mayAddProjects,
  mayNameProjects,
  ROLE_TEMPLATES,
  type Access,
  type AccessArea,
  type AccessRole,
  type WorkspaceMember,
} from '@vikha/domain';
import type { Asker } from '../application/author.ts';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import type { Hono, MiddlewareHandler } from 'hono';
import { json, keptBy, type Bound, type Ctx } from './answering.ts';
import { isOwnerOfCopy } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import { askingPerson } from './signIn.ts';
import type { Services } from './services.ts';
import { signInOf } from './signIns.ts';
import { servicesIn } from './requestWorkspace.ts';

/** A route's need: its method, its path, and the area and level it takes. */
interface Need {
  readonly method: string;
  readonly path: RegExp;
  readonly area: AccessArea;
  /** Another area that opens the route as well, where the use case judges by which of the two a save goes. */
  readonly orArea?: AccessArea;
  readonly level: 'view' | 'edit';
  /** What it does to the whole copy, as its refusal names it; absent for a route of one workspace. */
  readonly copys?: string;
}

/** The right a change to the whole copy takes in the workspace it is judged in (`requestWorkspace.ts`). */
const COPYS = { area: 'settings', level: 'edit' } as const;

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
  { method: 'POST', path: /^\/api\/workspace\/(tracker|work)$/, area: 'settings', level: 'edit' },
  { method: '*', path: /^\/api\/workspace\/calendar$/, area: 'settings', level: 'edit' },
  { method: 'GET', path: /^\/api\/rates$/, area: 'money', level: 'view' },
  { method: 'POST', path: /^\/api\/(payments\/|costs$)/, area: 'money', level: 'edit' },
  { method: 'POST', path: /^\/api\/tasks(\/|$)/, area: 'tasks', orArea: 'chart', level: 'edit' },
  { method: 'POST', path: /^\/api\/updates$/, ...COPYS, copys: 'starts an update' },
  { method: 'POST', path: /^\/api\/updates\/check$/, ...COPYS, copys: 'asks for new releases' },
  { method: 'PUT', path: /^\/api\/updates\/channel$/, ...COPYS, copys: 'changes the update channel' },
  { method: 'PUT', path: /^\/api\/updates\/night$/, ...COPYS, copys: 'turns the night updates on or off' },
  { method: 'GET', path: /^\/api\/members$/, area: 'people', level: 'view' },
  { method: 'PUT', path: /^\/api\/members$/, area: 'people', level: 'edit' },
  { method: 'POST', path: /^\/api\/invitations$/, area: 'people', level: 'edit' },
];

/** The answer to a person who is not in the workspace. */
const NOT_IN = 'You are not in this workspace';

/** What a route that reads who asks before anybody judged them is told it is not behind. */
const GUARD = 'the rights guard';

/** What the request needs, by its method and its path as the router matches it. */
function needOf(c: Ctx): Need | undefined {
  return NEEDS.find((need) => (need.method === '*' || need.method === c.req.method) && need.path.test(c.req.path));
}

/** Whether the member's rights open the route: by its area, or by the other that opens it as well. */
function isMet(member: WorkspaceMember, { area, orArea, level }: Need): boolean {
  return canDo(member, area, level) || (orArea !== undefined && canDo(member, orArea, level));
}

/** Why the person's rights in the workspace the request is served from do not let them; null when they do. */
function refusedHere(member: WorkspaceMember | null, need: Need | undefined): string | null {
  if (member?.state !== 'active') return NOT_IN;
  if (need === undefined || isMet(member, need)) return null;
  return `You may not ${need.level} the ${need.area} of this workspace`;
}

/** What a route of the whole copy is judged by: why the person's rights refuse it (null: they do not), what it does. */
interface Judged {
  readonly here: string | null;
  readonly does: string;
}

/**
 * Why a route of the whole copy is refused; null when it is not.
 *
 * @security a change to what the whole copy shares - what the person's rights say is the answer on the copy's own
 * machine; on a server the copy's owner alone passes, and a request that names nobody never does
 */
async function refusedCopyWide(c: Ctx, first: Services, { here, does }: Judged): Promise<string | null> {
  const email = c.get('signedIn')?.email ?? null;
  if (here === null && (await isOwnerOfCopy(c, first, { email, isAllowedHere: true }))) return null;
  return (isLocalCopy(c) ? here : null) ?? copyOwnersOnly(does);
}

/** The person's member found, their access kept for the routes, and a route they may not reach refused. */
function rightsGuard(first: Services): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const [person, need] = [c.get('signedIn'), needOf(c)];
    const member = person === undefined ? null : await servicesIn(c).team.memberOf(person.email);
    const here = person === undefined ? null : refusedHere(member, need);
    const refused = need?.copys === undefined ? here : await refusedCopyWide(c, first, { here, does: need.copys });
    if (refused !== null) return json(c, 403, { error: refused });
    if (member !== null) {
      c.set('access', accessOf(member));
      c.set('role', member.role);
      c.set('addsProjects', mayAddProjects(member));
    }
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
  return isOfNobody(c, services) ? ROLE_TEMPLATES.owner : keptBy(c, 'access', GUARD);
}

/**
 * The role of the person the request comes from, found and missed as their access is ({@link accessIn}).
 *
 * @throws Error as {@link accessIn}.
 */
export function roleOfAsker(c: Ctx, services: Services): AccessRole {
  return isOfNobody(c, services) ? 'owner' : keptBy(c, 'role', GUARD);
}

/** A project made, or a change of what one is called, by one who may not: refused, saying why. */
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

/** Why one who is neither the owner nor a manager makes no project. */
export const MAKERS_ONLY = 'Only the owner and the managers of this workspace make projects';

/**
 * Whom the request comes from, who makes projects in Vikha itself.
 *
 * @security making a project - the owner's and a manager's alone, whatever else a person may edit
 *
 * @throws NamingRefusedError when they do not.
 */
export function makerIn(c: Ctx, services: Services): Asker {
  if (!isOfNobody(c, services) && !keptBy(c, 'addsProjects', GUARD)) {
    throw new NamingRefusedError(MAKERS_ONLY);
  }
  return askerIn(c, services);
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
  const isAllowed = member !== null && need !== undefined && isMet(member, need);
  return isAllowed ? accessOf(member) : null;
}

/**
 * The rights guard on every request, `first` the services of the copy's first workspace.
 *
 * @remarks
 * It lets through a request that names nobody (one nobody signed in for, and on a copy without sign-in one nobody
 * entered by name), but on a server never to what the whole copy shares.
 */
export function rightsRoutes(app: Hono<Bound>, first: Services): void {
  app.use(rightsGuard(first));
}
