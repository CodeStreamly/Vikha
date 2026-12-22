// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in and out over HTTP: `/auth/start/<way>` sends the browser to the sign-in server, `/auth/back` takes its
 * answer, the sessions live in cookies the page cannot read (`signIns.ts`), and every `/api` route but the session's
 * and the switcher's list needs one.
 *
 * @remarks
 * A copy without sign-in set up (`Services.signIn` null) has none of these routes and keeps its `/api` open, served
 * only on its own machine's host names, where a person enters it by name (`who.ts`); on its own machine a copy with
 * sign-in offers that way too. Signing in adds the workspace it enters to the browser's list, under that account,
 * beside the others the browser keeps, and opens it; signing out leaves the sign-in the request came through, and
 * every workspace entered with it. A refused or cancelled sign-in goes back to the page as `/?signIn=<reason>`, which
 * the page shows on its sign-in screen. The tokens never reach the page, a log line or an error report.
 */
import type { Hono, MiddlewareHandler } from 'hono';
import type { SignInService } from '../application/signIn.ts';
import type { Session, SignedIn } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import { json, keptBy, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { bare, cookie, cookieOf } from './cookies.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import {
  carried,
  chosenSignIn,
  enteringLines,
  keptSignIns,
  leavingLines,
  OPEN,
  personBy,
  renewedLines,
  slotFor,
  takenOver,
  type Doors,
} from './signIns.ts';
import { isLocalCopy } from './hosts.ts';
import { FORGOTTEN, toldOf, waysHere, whoRoutes } from './who.ts';

/** How long a begun sign-in waits for its answer, in seconds. */
const WAITS = 10 * 60;

/** The answer to a request without a session. */
const SIGN_IN_FIRST = 'Sign in first';

/** The Set-Cookie lines that drop a session kept the way a browser kept it before it kept several. */
const DROPPED = [
  cookie('vikha_access', '', { path: '/', seconds: 0 }),
  cookie('vikha_refresh', '', { path: '/', seconds: 0 }),
];

/** The Set-Cookie line that drops a begun sign-in's verifier. */
const NO_VERIFIER = cookie('vikha_verifier', '', { path: '/auth', seconds: 0 });

/** Who a request comes from, through which of the browser's sign-ins, the name they entered by, what it asks for. */
interface Found {
  readonly person: SignedIn;
  readonly renewed: Session | null;
  readonly by: KeptSignIn | null;
  readonly asked: string | null;
  /** The name typed, for a person entered by name; null for an account. */
  readonly name: string | null;
}

/** An answer sending the browser elsewhere, with these cookies set. */
function sentTo(c: Ctx, location: string, cookies: readonly string[]): Response {
  return bare(c, { status: 302, cookies, location });
}

/** The page, told why the sign-in did not happen. */
function refused(c: Ctx, reason: string): Response {
  return sentTo(c, `/?signIn=${encodeURIComponent(reason)}`, [NO_VERIFIER]);
}

/**
 * Does this request need a session: every `/api` route but the one that says who is signed in and the switcher's
 * list, and the consent?
 *
 * @remarks
 * Entering by name (`/api/who`) is added before this guard, so it never meets it. It is asked of the path as the
 * router matches it (`c.req.path`, decoded), so an escaped letter opens nothing.
 */
function isClosed(c: Ctx): boolean {
  const path = c.req.path;
  const isOpen = path === '/api/session' || (path === '/api/workspaces' && c.req.method === 'GET');
  return (path.startsWith('/api/') && !isOpen) || path === '/mcp/consent';
}

/** Who the session kept the way a browser kept it before it kept several names, and what the request asks for. */
export async function legacyPerson(c: Ctx, doors: Doors, asked: string | null): Promise<Found | null> {
  const known = doors.signIn === null ? null : await doors.signIn.who(carried(c));
  return known === null ? null : { ...known, by: null, asked, name: null };
}

/** Who the request comes from, through the sign-in it is served through; null when it names nobody now. */
async function requestPerson(c: Ctx, doors: Doors): Promise<Found | null> {
  const chosen = chosenSignIn(c, keptSignIns(c));
  if (chosen === null) return null;
  const { by, asked } = chosen;
  if (by === null) return legacyPerson(c, doors, asked);
  const known = await personBy(c, by.way, doors);
  return known === null ? null : { ...known, by, asked, name: by.way.kind === 'name' ? by.way.name : null };
}

/**
 * The person every closed route needs: 401 without one where sign-in is set up.
 *
 * @remarks
 * A renewed session goes back in the answer's cookies. On a copy without sign-in the person entered by name is found,
 * and nobody is still let through.
 */
function sessionGuard(doors: Doors): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (!isClosed(c)) return next();
    const found = await requestPerson(c, doors);
    if (found === null) return doors.signIn === null ? next() : json(c, 401, { error: SIGN_IN_FIRST });
    c.set('signedIn', found.person);
    c.set('renewed', found.renewed);
    c.set('signedInBy', found.by);
    c.set('asked', found.asked);
    await next();
    const renewed = c.get('renewed') ?? null;
    if (renewed !== null) for (const line of renewedLines(found.by, renewed)) c.res.headers.append('Set-Cookie', line);
    return undefined;
  };
}

/** The account's session kept, the workspace it is served entered with it and opened, the verifier dropped. */
async function signedInto(
  c: Ctx,
  served: ServedWorkspaces,
  finished: { readonly person: SignedIn; readonly session: Session },
): Promise<Response> {
  const { person, session } = finished;
  const workspace = (await served.forPerson(person.email, cookieOf(c, OPEN) ?? null)).workspace.held();
  const way = { kind: 'account', session, email: person.email } as const;
  const signIn: KeptSignIn = { slot: slotFor('account', person.id), way, entered: [] };
  const entered = workspace === null ? null : { id: workspace.id, name: workspace.name };
  return sentTo(c, '/', [...enteringLines(keptSignIns(c), signIn, entered), NO_VERIFIER]);
}

/** The start and the answer of a sign-in. */
function startAndBack(app: Hono<Bound>, signIn: SignInService, served: ServedWorkspaces): void {
  app.get('/auth/start/:way{[a-z_]{1,32}}', (c) => {
    const begun = signIn.begin(c.req.param('way'), `${siteOrigin(c)}/auth/back`);
    if (begun === null) return json(c, 404, { error: 'Not Found' });
    return sentTo(c, begun.url, [cookie('vikha_verifier', begun.verifier, { path: '/auth', seconds: WAITS })]);
  });
  app.get('/auth/back', async (c) => {
    const [code, verifier] = [c.req.query('code'), cookieOf(c, 'vikha_verifier')];
    const error = c.req.query('error_description') ?? c.req.query('error');
    if (error !== undefined) return refused(c, error);
    if (code === undefined || verifier === undefined) return refused(c, 'The sign-in expired; start it again');
    const finished = await signIn.finish(code, verifier);
    if (!finished.ok) return refused(c, finished.reason);
    return signedInto(c, served, finished);
  });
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

/** The person as the page is told, in the workspace the request is served from: their role there. */
async function viewerIn(found: Found, served: ServedWorkspaces): Promise<unknown> {
  const services = await served.forPerson(found.person.email, found.asked);
  const { entry, signIn } = services;
  const person = await (found.name === null ? signIn?.viewer(found.person) : entry.viewer(found.name));
  return person ? toldOf(person) : null;
}

/** The names the copy was entered by, as the sign-in lists them, on a copy on its own machine only (#379). */
async function namesHere(c: Ctx, services: Services): Promise<{ names?: string[] }> {
  return isLocalCopy(c) ? { names: await services.entry.known() } : {};
}

/**
 * Who is signed in, their role in the workspace open, the ways, and whether the copy is empty; to a browser not signed
 * in on a copy on its own machine, also the names it was entered by.
 */
function sessionRoute(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  const doors = { signIn: services.signIn, entry: services.entry, names: services.names };
  const error = services.signIn === null ? 'Enter first' : SIGN_IN_FIRST;
  app.get('/api/session', async (c) => {
    const about = { ways: waysHere(c, services.signIn?.ways() ?? []), empty: services.workspace.isEmpty() };
    const found = await requestPerson(c, doors);
    const person = found === null ? null : await viewerIn(found, served);
    if (found === null || person === null) return json(c, 401, { error, ...about, ...(await namesHere(c, services)) });
    const answer = json(c, 200, { person, ...about });
    const lines = found.renewed === null ? [] : renewedLines(found.by, found.renewed);
    for (const line of lines) answer.headers.append('Set-Cookie', line);
    return answer;
  });
}

/** Entering by name on the copy's own machine (`who.ts`), the session, and sign-in's routes and guard when it is set up. */
export function signInRoutes(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  const { signIn, entry, names } = services;
  whoRoutes(app, services, served);
  sessionRoute(app, services, served);
  app.use(sessionGuard({ signIn, entry, names }));
  if (signIn === null) return;
  startAndBack(app, signIn, served);
  app.post('/api/sign-out', async (c) => signedOut(c, signIn));
}
