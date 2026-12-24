// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in and out over HTTP: a sign-in started and answered (`startAndBack.ts`), the sessions in cookies the page
 * cannot read (`signIns.ts`), and every `/api` route but the session's and the switcher's list in need of one.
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
import type { Session, SignedIn } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import { firstOpened, openedLines, personAt } from './addressedPerson.ts';
import { json, keptBy, type Bound, type Ctx } from './answering.ts';
import { bare, cookie, cookieOf } from './cookies.ts';
import { keptWithinBound } from './leftSignIns.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import {
  carried,
  chosenSignIn,
  doorsOf,
  keptSignIns,
  leavingLines,
  personBy,
  OPEN,
  renewedLines,
  signInOf,
  takenOver,
  type Doors,
} from './signIns.ts';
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

/** Who a request comes from, through which of the browser's sign-ins, the name they entered by, what it asks for. */
interface Found {
  readonly person: SignedIn;
  readonly renewed: Session | null;
  readonly by: KeptSignIn | null;
  readonly asked: string | null;
  /** The name typed, for a person entered by name; null for an account. */
  readonly name: string | null;
}

/** The routes answered with no session, besides the session's own: the switcher's list, and what an invitation opens. */
const OPEN_ROUTES = ['GET /api/workspaces', 'POST /api/invitations/read'];

/**
 * Does this request need a session: every `/api` route but the one that says who is signed in, the switcher's list
 * and what an invitation's link opens, and the consent?
 *
 * @remarks
 * Entering by name (`/api/who`) is added before this guard, so it never meets it. It is asked of the path as the
 * router matches it (`c.req.path`, decoded), so an escaped letter opens nothing.
 */
function isClosed(c: Ctx): boolean {
  const path = c.req.path;
  const isOpen = path === '/api/session' || OPEN_ROUTES.includes(`${c.req.method} ${path}`);
  return (path.startsWith('/api/') && !isOpen) || path === '/mcp/consent';
}

/** Who the session kept the way a browser kept it before it kept several names, and what the request asks for. */
export async function legacyPerson(c: Ctx, doors: Doors, asked: string | null): Promise<Found | null> {
  const known = doors.signIn === null ? null : await doors.signIn.who(carried(c));
  return known === null ? null : { ...known, by: null, asked, name: null };
}

/** The name typed for this sign-in; null for an account's. */
function nameIn({ way }: KeptSignIn): string | null {
  return way.kind === 'name' ? way.name : null;
}

/** Who the request comes from, through the sign-in it is served through; null when it names nobody now. */
async function requestPerson(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Found | null> {
  const at = c.get('at');
  if (at !== undefined) {
    const met = await personAt(c, at, { doors, served });
    return met === null ? null : { ...met, asked: at.id, name: nameIn(met.by) };
  }
  const chosen = chosenSignIn(c, keptSignIns(c));
  if (chosen === null) return null;
  const { by, asked } = chosen;
  if (by === null) return legacyPerson(c, doors, asked);
  const known = await personBy(c, by.way, doors);
  return known === null ? null : { ...known, by, asked, name: nameIn(by) };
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
    const found = await requestPerson(c, doors, served);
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

/** The person a request comes from: on a copy without sign-in the one entered by name, if any; else the signed-in one. */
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

/**
 * The person as the page is told, in the workspace the request is served from: their role and their own rights there;
 * the photo of the account they came with is their teammates' to see from now on.
 */
async function viewerIn(found: Found, served: ServedWorkspaces): Promise<unknown> {
  const services = await served.forPerson(found.person.email, found.asked);
  if (found.name === null)
    await photoOfEntered({ copy: services.workspace, profiles: services.profiles }, found.person);
  const { entry, signIn } = services;
  const person = await (found.name === null ? signIn?.viewer(found.person) : entry.viewer(found.name));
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

/**
 * Who is signed in, their role in the workspace open, the ways, and whether the copy is empty; to a browser not signed
 * in on a copy on its own machine, also the names it was entered by; to a person not in the workspace at the address,
 * the ways and the account they came with, and nothing of the workspace.
 */
function sessionRoute(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  app.get('/api/session', async (c) => {
    const doors = doorsOf(c, services);
    const { error, ways } = offered(c, doors.signIn);
    const about = { ways, empty: services.workspace.isEmpty() };
    const found = await requestPerson(c, doors, served);
    if (c.get('chosen')?.isIn === false) return notMember(c, { ways, email: accountOf(found) });
    const person = found === null ? null : await viewerIn(found, served);
    if (found === null || person === null) return json(c, 401, { error, ...about, ...(await namesHere(c, services)) });
    await cameInto(served, firstOpened(c), found.person.email);
    const answer = json(c, 200, { person, ...about });
    for (const line of openedLines(c, found)) answer.headers.append('Set-Cookie', line);
    return answer;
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
