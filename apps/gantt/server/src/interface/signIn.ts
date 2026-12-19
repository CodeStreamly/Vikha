// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in and out over HTTP: `/auth/start/<way>` sends the browser to the sign-in server, `/auth/back` takes its
 * answer, the session lives in cookies the page cannot read, and every `/api` route but `/api/session` needs it.
 *
 * @remarks
 * A copy without sign-in set up (`Services.signIn` null) has none of these routes and keeps its `/api` open, served
 * only on its own machine's host names, where a person enters it by name (`who.ts`); on its own machine a copy with
 * sign-in offers that way too. A refused or cancelled sign-in goes back to the page as `/?signIn=<reason>`, which the
 * page shows on its sign-in screen. The tokens never reach the page, a log line or an error report.
 */
import type { Hono, MiddlewareHandler } from 'hono';
import type { EntryService } from '../application/entry.ts';
import type { Carried, SignInService } from '../application/signIn.ts';
import type { Session, SignedIn } from '../application/signInPorts.ts';
import { json, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { bare, cookie, cookieOf, KEPT } from './cookies.ts';
import type { Services } from './services.ts';
import { FORGOTTEN, namedPerson, namedSignedIn, waysHere, whoRoutes } from './who.ts';

/** How long a begun sign-in waits for its answer, in seconds. */
const WAITS = 10 * 60;

/** The answer to a request without a session. */
const SIGN_IN_FIRST = 'Sign in first';

/** The Set-Cookie lines that keep a session. */
function kept(session: Session): string[] {
  return [
    cookie('vikha_access', session.access, { path: '/', seconds: KEPT }),
    cookie('vikha_refresh', session.refresh, { path: '/', seconds: KEPT }),
  ];
}

/** The Set-Cookie lines that drop a session. */
const DROPPED = [
  cookie('vikha_access', '', { path: '/', seconds: 0 }),
  cookie('vikha_refresh', '', { path: '/', seconds: 0 }),
];

/** The Set-Cookie line that drops a begun sign-in's verifier. */
const NO_VERIFIER = cookie('vikha_verifier', '', { path: '/auth', seconds: 0 });

/** What the request carries of a session. */
function carried(c: Ctx): Carried {
  return { access: cookieOf(c, 'vikha_access'), refresh: cookieOf(c, 'vikha_refresh') };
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
 * Does this path need a session: every `/api` route but the one that says who is signed in, and the consent?
 *
 * @remarks
 * Entering by name (`/api/who`) is added before this guard, so it never meets it.
 * It is asked of the path as the router matches it (`c.req.path`, decoded), so an escaped letter opens nothing.
 */
function isClosed(path: string): boolean {
  return (path.startsWith('/api/') && path !== '/api/session') || path === '/mcp/consent';
}

/** The session every closed route needs: 401 without it; a renewed one goes back in the answer's cookies. */
function sessionGuard(signIn: SignInService, entry: EntryService): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (!isClosed(c.req.path)) return next();
    const known = await signIn.who(carried(c));
    if (known === null) return namedOnly(c, entry, next);
    c.set('signedIn', known.person);
    c.set('renewed', known.renewed);
    await next();
    const renewed = c.get('renewed') ?? null;
    if (renewed !== null) for (const line of kept(renewed)) c.res.headers.append('Set-Cookie', line);
  };
}

/** The person entered by name on a local copy let through, as the signed-in are; 401 when nobody entered either. */
async function namedOnly(c: Ctx, entry: EntryService, next: () => Promise<void>): Promise<Response | undefined> {
  const named = await namedSignedIn(c, entry);
  if (named === null) return json(c, 401, { error: SIGN_IN_FIRST });
  c.set('signedIn', named);
  await next();
  return undefined;
}

/** The start and the answer of a sign-in. */
function startAndBack(app: Hono<Bound>, signIn: SignInService): void {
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
    const exchanged = await signIn.finish(code, verifier);
    if (!exchanged.ok) return refused(c, exchanged.reason);
    return sentTo(c, '/', [...kept(exchanged.session), NO_VERIFIER]);
  });
}

/**
 * The person the request's session names, as the guard found them.
 *
 * @throws Error when the guard did not run before the route: a route that needs a person is a closed one.
 */
export function signedInPerson(c: Ctx): SignedIn {
  const person = c.get('signedIn');
  if (person === undefined) throw new Error(`${c.req.path} is not behind the session guard`);
  return person;
}

/** The person a request comes from: on a copy without sign-in the one entered by name, else the signed-in one. */
export async function askingPerson(c: Ctx, services: Services): Promise<SignedIn | null> {
  return services.signIn === null ? namedSignedIn(c, services.entry) : signedInPerson(c);
}

/**
 * End the request's session and answer 204 with its cookies dropped, and who entered by name forgotten.
 *
 * @remarks
 * A session the guard renewed on the way in is the one ended, and its new cookies are not sent: the access token the
 * browser carried had expired, and sending the renewed one would sign the person back in.
 */
export async function signedOut(c: Ctx, signIn: SignInService): Promise<Response> {
  const renewed = c.get('renewed') ?? null;
  c.set('renewed', null);
  await signIn.end(renewed ?? carried(c));
  return bare(c, { status: 204, cookies: [...DROPPED, FORGOTTEN] });
}

/** The session of the person entered by name, with the ways and the copy's state; 401 when nobody entered. */
async function namedSession(c: Ctx, entry: EntryService, about: Record<string, unknown>): Promise<Response> {
  const person = await namedPerson(c, entry);
  return person === null ? json(c, 401, { error: SIGN_IN_FIRST, ...about }) : json(c, 200, { person, ...about });
}

/** Who is signed in and whether the copy is empty (its first person in makes its workspace), and the way out. */
function sessionRoutes(app: Hono<Bound>, signIn: SignInService, entry: EntryService): void {
  app.get('/api/session', async (c) => {
    const known = await signIn.who(carried(c));
    const [ways, isEmpty] = [waysHere(c, signIn.ways()), signIn.isEmpty()];
    if (known === null) return namedSession(c, entry, { ways, empty: isEmpty });
    const answer = json(c, 200, { person: await signIn.viewer(known.person), ways, empty: isEmpty });
    if (known.renewed !== null) for (const line of kept(known.renewed)) answer.headers.append('Set-Cookie', line);
    return answer;
  });
  app.post('/api/sign-out', async (c) => signedOut(c, signIn));
}

/** Entering by name on the copy's own machine (`who.ts`), and sign-in's routes and guard when it is set up. */
export function signInRoutes(app: Hono<Bound>, services: Services): void {
  const { signIn, entry } = services;
  whoRoutes(app, services);
  if (signIn === null) return;
  app.use(sessionGuard(signIn, entry));
  startAndBack(app, signIn);
  sessionRoutes(app, signIn, entry);
}
