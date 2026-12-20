// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace each request is served from: the one its `vikha_workspace` cookie names, when the person the session
 * guard found is an active member of it, as the rights guard lets in; else that person's own first workspace; else the
 * copy's first.
 *
 * @remarks
 * Runs after the session guard and before the rights guard, which then finds the person in that workspace. A request
 * nobody signed in for (the page's files, the session's own route, the agents' entry), a request to what acts on the
 * whole copy (its updates, the agents' consent window) and every request of a copy without sign-in are served from the
 * copy's first workspace. The cookie is only read here: a person who does not
 * belong to the workspace it names is served their own, never that one. It is written closed to the page's scripts,
 * as every cookie of the copy is (`cookies.ts`).
 *
 * @security the request's workspace - a cookie never opens a workspace its person does not belong to
 */
import type { Hono, MiddlewareHandler } from 'hono';
import { keptBy, type Bound, type Ctx } from './answering.ts';
import { cookieOf } from './cookies.ts';
import type { Services, ServedWorkspaces } from './services.ts';

/** The cookie that names the workspace a browser asks for. */
const WORKSPACE = 'vikha_workspace';

/**
 * What acts on the whole copy, never on one workspace: its updates, and the agents' entry with its consent window.
 *
 * @remarks
 * The agents' entry serves the copy's first workspace until it follows each workspace (#245). A person reaches what
 * is here, and is given rights over it, as a member of the copy's first.
 */
const COPY_WIDE = /^\/(api\/updates(\/|$)|mcp(\/|$))/;

/** The services of the request's workspace, kept for the routes. */
function servedFrom(served: ServedWorkspaces): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const person = c.get('signedIn');
    const isOwn = person !== undefined && !COPY_WIDE.test(c.req.path);
    c.set('services', isOwn ? await served.forPerson(person.email, cookieOf(c, WORKSPACE) ?? null) : served.first());
    await next();
  };
}

/** Every request after this is served from its workspace. */
export function requestWorkspaceRoutes(app: Hono<Bound>, served: ServedWorkspaces): void {
  app.use(servedFrom(served));
}

/**
 * The services of the workspace the request is served from.
 *
 * @throws Error when the route was added before the request's workspace was found: every route that reads a
 * workspace comes after it.
 */
export function servicesIn(c: Ctx): Services {
  return keptBy(c, 'services', "the guard that finds the request's workspace");
}

/** The copy as one workspace: what serves a copy that holds only these services. */
export function oneWorkspace(services: Services): ServedWorkspaces {
  return { first: () => services, forPerson: () => Promise.resolve(services) };
}
