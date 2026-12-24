// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in and out over HTTP: a sign-in started and answered (`startAndBack.ts`), the sessions in cookies the page
 * cannot read (`signIns.ts`), and every `/api` route but the session's, the switcher's list and the invitations of the
 * browser's accounts in need of one.
 *
 * @remarks
 * Whether sign-in is set up is asked for each request, once (`signInOf`). A copy without it (`Services.signIn` null)
 * answers these routes 404 and keeps its `/api` open, served only on its own machine's host names, where a person
 * enters it by name (`who.ts`); on its own machine a copy with sign-in offers that way too. Signing in adds the
 * workspace it enters to the browser's list, under that account, beside the others the browser keeps, and opens it;
 * signing out leaves the sign-in the request came through, and every workspace entered with it. The tokens never reach
 * the page, a log line or an error report.
 */
import type { Hono, MiddlewareHandler } from 'hono';
import { photoOfEntered } from '../application/profiles.ts';
import type { SignInService } from '../application/signIn.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import { answeredInNone, isSaidEmpty } from './accountInNone.ts';
import { firstOpened, openedLines } from './addressedPerson.ts';
import { json, keptBy, type Bound, type Ctx } from './answering.ts';
import { bare, cookie, cookieOf } from './cookies.ts';
import { toldOfOwner } from './copyOwner.ts';
import { keptWithinBound } from './leftSignIns.ts';
import { personOrAccount, requestPerson, type Found } from './requestPerson.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import { carried, doorsOf, leavingLines, OPEN, renewedLines, signInOf, takenOver, type Doors } from './signIns.ts';
import { isLocalCopy } from './hosts.ts';
import { notMember } from './places.ts';
import { startAndBack } from './startAndBack.ts';
import { cameInto } from './visits.ts';
import { FORGOTTEN, leftByName, toldOf, waysHere, whoRoutes } from './who.ts';

/** The answer to a request without a session. */
const SIGN_IN_FIRST = 'Sign in first';

/** The Set-Cookie lines that drop a session kept the way a browser kept it before it kept several. */
const DROPPED = [
  cookie('vikha_access', '', { path: '/', seconds: 0 }),
  cookie('vikha_refresh', '', { path: '/', seconds: 0 }),
];

/**
 * The routes answered with no session, besides the session's own: the switcher's list, what an invitation opens, and
 * the invitations of the browser's accounts, which check each account themselves (`openInvitations.ts`).
 */
const OPEN_ROUTES = [
  'GET /api/workspaces',
  'POST /api/invitations/read',
  'GET /api/invitations',
  'POST /api/invitations/accept-open',
];

/** The route that ends a sign-in, an account's in no workspace too: the session is its own (#388). */
const OWN_ROUTES = ['POST /api/sign-out'];

/** The routes an account in no workspace may ask for on a copy on its own machine: they make it a workspace (#388). */
const MAKING_ROUTES = ['POST /api/workspaces', 'GET /api/workspaces/address'];

/** The closed routes that are not under `/api`: the consent, and the start of the trial of a client. */
const OUTSIDE_API = ['/mcp/consent', '/auth/trial'];

/** Is this request for one of these routes? */
function isAmong(c: Ctx, routes: readonly string[]): boolean {
  return routes.includes(`${c.req.method} ${c.req.path}`);
}

/**
 * Does this request need a session: every `/api` route but the one that says who is signed in and those answered with
 * none, the consent, and the start of a client's trial?
 *
 * @remarks
 * Entering by name (`/api/who`) is added before this guard, so it never meets it. It is asked of the path as the
 * router matches it (`c.req.path`, decoded), so an escaped letter opens nothing.
 */
function isClosed(c: Ctx): boolean {
  const path = c.req.path;
  const isOpen = path === '/api/session' || isAmong(c, OPEN_ROUTES);
  return (path.startsWith('/api/') && !isOpen) || OUTSIDE_API.includes(path);
}

/**
 * The person a closed route is asked for by: in a workspace, or an account in none where the route is its own.
 *
 * @security an account in no workspace - it signs out, and on a copy on its own machine alone makes a workspace
 */
async function closedFor(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Found | null> {
  const isAccounts = isAmong(c, OWN_ROUTES) || (isLocalCopy(c) && isAmong(c, MAKING_ROUTES));
  if (!isAccounts) return requestPerson(c, doors, served);
  const { found, outside } = await personOrAccount(c, doors, served);
  return found ?? outside;
}

/**
 * The person every closed route needs: 401 without one where sign-in is set up.
 *
 * @remarks
 * A renewed session goes back in the answer's cookies. On a copy without sign-in the person entered by name is found,
 * and nobody is still let through, but never at a workspace's address: what is served there is that workspace's.
 */
function sessionGuard(services: Services, served: ServedWorkspaces): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (!isClosed(c)) return next();
    const doors = doorsOf(c, services);
    const found = await closedFor(c, doors, served);
    const isOpen = doors.signIn === null && c.get('at') === undefined;
    if (found === null) return isOpen ? next() : json(c, 401, { error: SIGN_IN_FIRST });
    c.set('signedIn', found.person);
    c.set('renewed', found.renewed);
    c.set('signedInBy', found.by);
    c.set('asked', found.asked);
    await next();
    const renewed = c.get('renewed') ?? null;
    if (renewed !== null)
      for (const line of renewedLines(found.by, renewed, cookieOf(c, OPEN))) c.res.headers.append('Set-Cookie', line);
    return undefined;
  };
}

/**
 * The person the request's session names, as the guard found them.
 *
 * @throws Error when the guard did not run before the route: a route that needs a person is a closed one.
 */
export function signedInPerson(c: Ctx): SignedIn {
  return keptBy(c, 'signedIn', 'the session guard');
}

/**
 * The person a request comes from: on a copy without sign-in the one entered by name, if any; else the signed-in one.
 */
export function askingPerson(c: Ctx, services: Services): SignedIn | null {
  return services.signIn === null ? (c.get('signedIn') ?? null) : signedInPerson(c);
}

/**
 * End the sign-in the request came through and answer 204 with its cookies dropped; a session kept before the browser
 * kept several is ended with the cookies it was kept in, and who entered by name forgotten.
 *
 * @remarks
 * A session the guard renewed on the way in is the one ended, and its new cookies are not sent: the access token the
 * browser carried had expired, and sending the renewed one would sign the person back in.
 */
export async function signedOut(c: Ctx, signIn: SignInService): Promise<Response> {
  const { by, renewed } = takenOver(c);
  if (by === null) {
    await signIn.end(renewed ?? carried(c));
    return bare(c, { status: 204, cookies: [...DROPPED, FORGOTTEN] });
  }
  if (by.way.kind === 'account') await signIn.end(renewed ?? by.way.session);
  return bare(c, { status: 204, cookies: leavingLines(by) });
}

/** The email of the account a person came with; null for one entered by name, whose address is made up. */
function accountOf(found: Found | null): string | null {
  return found?.name === null ? found.person.email : null;
}

/** The person signed in with an account, as this workspace knows them, their account's photo kept for their teammates. */
async function accountIn(
  { workspace, profiles, signIn }: Services,
  person: SignedIn,
): Promise<Awaited<ReturnType<SignInService['viewer']>> | undefined> {
  await photoOfEntered({ copy: workspace, profiles }, person);
  return signIn?.viewer(person);
}

/**
 * The person as the page is told, in the workspace the request is served from: their role and their own rights there;
 * the photo of the account they came with is their teammates' to see from now on.
 */
async function viewerIn(found: Found, served: ServedWorkspaces): Promise<unknown> {
  const services = await served.forPerson(found.person.email, found.asked);
  const person = await (found.name === null ? accountIn(services, found.person) : services.entry.viewer(found.name));
  return person ? toldOf(services, person) : null;
}

/** The ways into the copy the request may use, and what a browser that took none is told. */
function offered(c: Ctx, signIn: SignInService | null): { readonly error: string; readonly ways: readonly string[] } {
  if (signIn === null) return { error: 'Enter first', ways: waysHere(c, []) };
  return { error: SIGN_IN_FIRST, ways: waysHere(c, signIn.ways()) };
}

/** The names the copy was entered by, as the sign-in lists them, on a copy on its own machine only (#379). */
async function namesHere(c: Ctx, services: Services): Promise<{ names?: string[] }> {
  return isLocalCopy(c) ? { names: await services.entry.known() } : {};
}

/** The answer about this person's session, with the cookies that keep it as renewed and list the workspace opened. */
function toldFor(c: Ctx, found: Found, answer: Response): Response {
  for (const line of openedLines(c, found)) answer.headers.append('Set-Cookie', line);
  return answer;
}

/**
 * Who is signed in, their role in the workspace open, the ways, and whether the copy is empty; on a copy on its own
 * machine also the names it was entered by, on a server that the copy is not the person's own; to an account in no
 * workspace, that it is in none; to a person not in the workspace at the address, the ways and the account they came
 * with, and nothing of the workspace.
 */
function sessionRoute(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  app.get('/api/session', async (c) => {
    const doors = doorsOf(c, services);
    const { error, ways } = offered(c, doors.signIn);
    const { found, outside } = await personOrAccount(c, doors, served);
    if (c.get('chosen')?.isIn === false) return notMember(c, { ways, email: accountOf(found) });
    const names = await namesHere(c, services);
    const about = { ways, empty: await isSaidEmpty(c, served), ...names };
    const nobody = { error, ...about };
    if (outside !== null) {
      const asking = { outside, offers: { ways, ...names }, nobody };
      return toldFor(c, outside, await answeredInNone(c, served, asking));
    }
    const person = found === null ? null : await viewerIn(found, served);
    if (found === null || person === null) return json(c, 401, nobody);
    await cameInto(served, firstOpened(c), found.person.email);
    const owning = await toldOfOwner(c, served.first(), found.person.email);
    return toldFor(c, found, json(c, 200, { person, ...about, ...owning }));
  });
}

/**
 * Entering by name on the copy's own machine (`who.ts`), the session, sign-in's routes and the guard: each request by
 * the sign-in the copy has when it comes.
 */
export function signInRoutes(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  app.use((c, next) => {
    c.set('signIn', services.signIn);
    c.set('now', services.moment.seconds());
    return next();
  });
  app.use(keptWithinBound(services.reporter));
  whoRoutes(app, services, served);
  sessionRoute(app, services, served);
  app.use(sessionGuard(services, served));
  startAndBack(app, served);
  app.post('/api/sign-out', async (c) => {
    const signIn = signInOf(c);
    return signIn === null ? leftByName(c) : signedOut(c, signIn);
  });
}
