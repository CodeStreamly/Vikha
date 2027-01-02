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
import type { Requester } from '../application/access.ts';
import { photoOfEntered } from '../application/profiles.ts';
import type { SignInService } from '../application/signIn.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import { answeredInNone, isOfNone, isSaidEmpty } from './accountInNone.ts';
import { firstOpened, listedHere } from './addressedPerson.ts';
import { json, keptBy, type Bound, type Ctx } from './answering.ts';
import { bare } from './cookies.ts';
import { toldOfOwner } from './copyOwner.ts';
import { keptWithinBound } from './leftSignIns.ts';
import { carried, deadDropped, LONE_DROPPED } from './loneSession.ts';
import { passedKept } from './passedOn.ts';
import { offeredHere } from './nameWay.ts';
import { personOrAccount, type Found, type Met } from './requestPerson.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import { doorsOf, leavingLines, signInOf, takenOver, type Doors } from './signIns.ts';
import { lastKept, leadField } from './lastOpened.ts';
import { homeField, notMember } from './places.ts';
import { startAndBack } from './startAndBack.ts';
import { cameInto, onTeam } from './visits.ts';
import { FORGOTTEN, leftByName, toldOf, whoRoutes } from './who.ts';

/** The answer to a request without a session. */
const SIGN_IN_FIRST = 'Sign in first';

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
 * The person a closed route is asked for by, in a workspace, or in none where the route is theirs too; and whoever in
 * none asks, theirs or not.
 *
 * @security somebody in no workspace - refused every other route, also on a copy without sign-in, where a request that
 * names nobody is the owner's
 */
async function closedFor(c: Ctx, doors: Doors, served: ServedWorkspaces): Promise<Met> {
  const { found, outside } = await personOrAccount(c, doors, served);
  if (outside === null) return { found, outside };
  return { found: (await isOfNone(c, served, outside)) ? outside : null, outside };
}

/** Whether a request that names nobody is the owner's: on a copy without sign-in, but never at a workspace's address. */
function isOwners(c: Ctx, doors: Doors): boolean {
  return doors.signIn === null && c.get('at') === undefined;
}

/**
 * Who sends a request, whether its route needs a session or not: the person the browser is signed in as, in a workspace
 * or in none; whoever opens a copy without sign-in; null for anybody else.
 *
 * @invariant whom the guard found is not looked for again - a session is renewed once a request
 */
export async function requesterOf(c: Ctx, served: ServedWorkspaces): Promise<Requester | null> {
  const guarded = c.get('signedIn');
  if (guarded !== undefined) return { email: guarded.email };
  const doors = doorsOf(c, served.first());
  const { found, outside } = await personOrAccount(c, doors, served);
  const met = found ?? outside;
  if (met !== null) return { email: met.person.email };
  return isOwners(c, doors) ? { email: null } : null;
}

/**
 * The person every closed route needs: 401 without one where sign-in is set up.
 *
 * @remarks
 * On a copy without sign-in the person entered by name is found,
 * and nobody is still let through, but never at a workspace's address: what is served there is that workspace's.
 */
function sessionGuard(services: Services, served: ServedWorkspaces): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (!isClosed(c)) return next();
    const doors = doorsOf(c, services);
    const { found, outside } = await closedFor(c, doors, served);
    if (found === null) return outside === null && isOwners(c, doors) ? next() : json(c, 401, { error: SIGN_IN_FIRST });
    c.set('signedIn', found.person);
    c.set('renewed', found.renewed);
    c.set('signedInBy', found.by);
    c.set('asked', found.asked);
    return next();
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
 * End the sign-in the request came through and answer 204 with its cookies dropped; the lone session is ended with
 * its own two, and who entered by name forgotten.
 *
 * @remarks
 * A session the guard renewed on the way in is the one ended, and its new cookies are not sent: the access token the
 * browser carried had expired, and sending the renewed one would sign the person back in.
 */
export async function signedOut(c: Ctx, signIn: Pick<SignInService, 'end'>): Promise<Response> {
  const { by, renewed } = takenOver(c);
  if (by === null) {
    await signIn.end(renewed ?? carried(c));
    return bare(c, { status: 204, cookies: [...LONE_DROPPED, FORGOTTEN] });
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
 * the photo of the account they came with is their teammates' to see from now on, and whoever works there is on its team.
 */
async function viewerIn(found: Found, served: ServedWorkspaces): Promise<unknown> {
  const services = await served.forPerson(found.person.email, found.asked);
  await onTeam(services, found.person);
  const person = await (found.name === null ? accountIn(services, found.person) : services.entry.viewer(found.name));
  return person ? toldOf(services, person) : null;
}

/** The answer about this person's session, with the cookies that list the workspace opened and keep it as the last. */
function toldFor(c: Ctx, found: Found, answer: Response): Response {
  for (const line of [...listedHere(c, found.renewed), ...lastKept(c)]) answer.headers.append('Set-Cookie', line);
  return answer;
}

/**
 * Who is signed in, their role in the workspace open, the ways, and whether the copy is empty; on a copy on its own
 * machine also the names it was entered by, where a name is a way in (`nameWay.ts`), on a server that the copy is not
 * the person's own, at a workspace's address
 * the copy's own (`home`), where a page that cannot list the workspaces learns it, and at the copy's own on its own
 * machine where the page goes on to (`lead`, `lastOpened.ts`); to an account or a name
 * in no workspace, that it is in none; to a person not in the workspace at the address, the ways and the account they came
 * with, and nothing of the workspace.
 */
function sessionRoute(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  app.get('/api/session', async (c) => {
    const doors = doorsOf(c, services);
    const offers = await offeredHere(c, { signIn: doors.signIn, services, served });
    const { found, outside } = await personOrAccount(c, doors, served);
    if (c.get('chosen')?.where === 'elsewhere') return notMember(c, { ways: offers.ways, email: accountOf(found) });
    const { ways, ...names } = offers;
    const about = { ways, empty: await isSaidEmpty(c, served), ...names };
    if (outside !== null) return answeredInNone(c, served, { outside, offers });
    const person = found === null ? null : await viewerIn(found, served);
    const leading = { ...about, ...(await leadField(c, served, found)) };
    if (found === null || person === null)
      return json(c, 401, { error: doors.signIn === null ? 'Enter first' : SIGN_IN_FIRST, ...leading });
    await cameInto(served, firstOpened(c), found.person.email);
    const owning = await toldOfOwner(c, served.first(), found.person.email);
    return toldFor(c, found, json(c, 200, { person, ...leading, ...owning, ...homeField(c) }));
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
  app.use(passedKept());
  app.use(deadDropped(services.reporter));
  whoRoutes(app, services, served);
  sessionRoute(app, services, served);
  app.use(sessionGuard(services, served));
  startAndBack(app, served);
  app.post('/api/sign-out', async (c) => {
    const signIn = signInOf(c);
    return signIn === null ? leftByName(c) : signedOut(c, signIn);
  });
}
