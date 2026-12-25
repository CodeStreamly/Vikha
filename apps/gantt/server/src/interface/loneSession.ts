// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The lone session: the one session a browser kept before it kept several sign-ins, in `vikha_access` and
 * `vikha_refresh`, with no slot and no list of the workspaces entered.
 *
 * @remarks
 * The cookies live thirty days at one host name, whichever copy stands there, so a browser may send one this copy knows
 * nothing of. It is asked about when a request first needs its word, and by every `GET /api/session`; what the sign-in
 * server said holds for that request, and until then it counts as live. A live one of an account nobody vouches for is
 * ended at the server, and names nobody from then on. A server that fails to answer, or answers «not now», has said
 * nothing.
 *
 * Past a dead one only the requests that ask who is there are served through a sign-in the browser keeps, as if it had
 * not been sent. The page of any other was opened for the person it named, so it is refused, each time: a dead one
 * leaves the browser only with the answer of `GET /api/session`, which tells the page whom it is open for from now on.
 * On a copy with no sign-in every one is dead and refuses nothing.
 *
 * @security every request that carries the two cookies - they stand for a person only by the sign-in server's word,
 * never by being there; and past a dead one nothing is written, opened or ended as another person of the browser's
 * until the page was told who that is
 */
import type { MiddlewareHandler } from 'hono';
import type { ErrorReporter } from '../application/ports.ts';
import type { SignInService } from '../application/signIn.ts';
import type { Carried, Session, Standing } from '../application/signInPorts.ts';
import { KEPT } from '../common/kept.ts';
import { requestFields, type Bound, type Ctx } from './answering.ts';
import { cookie, cookieOf } from './cookies.ts';
import { passOn } from './passedOn.ts';

/** The cookies of its access token and of its refresh token. */
const [ACCESS, REFRESH] = ['vikha_access', 'vikha_refresh'];

/** The names of the lone session's cookies. */
export const LONE: readonly string[] = [ACCESS, REFRESH];

/** The request a page starts with: its answer tells the page whom it is open for. */
const SESSION = 'GET /api/session';

/** The requests that ask who is there: past a dead lone session they go on to a sign-in the browser keeps. */
const WHO_IS_THERE = [SESSION, 'GET /api/workspaces', 'GET /api/invitations'];

/** The Set-Cookie lines that keep the lone session. */
export function loneLines({ access, refresh }: Session): string[] {
  return [cookie(ACCESS, access, { path: '/', seconds: KEPT }), cookie(REFRESH, refresh, { path: '/', seconds: KEPT })];
}

/** The Set-Cookie lines that drop the lone session. */
export const LONE_DROPPED: readonly string[] = LONE.map((name) => cookie(name, '', { path: '/', seconds: 0 }));

/** What the request carries of the lone session. */
export function carried(c: Ctx): Carried {
  return { access: cookieOf(c, ACCESS), refresh: cookieOf(c, REFRESH) };
}

/** What is asked: the method and the path. */
function askedOf(c: Ctx): string {
  return `${c.req.method} ${c.req.path}`;
}

/** Whether the browser sends the lone session's cookies, whoever they name. */
function isSent(c: Ctx): boolean {
  return LONE.some((name) => (cookieOf(c, name) ?? '') !== '');
}

/** Whether the browser sends a lone session that is not known to name nobody. */
export function hasLone(c: Ctx): boolean {
  return isSent(c) && c.get('signIn') !== null && c.get('lone') !== null;
}

/** Whether the request ends at a lone session known to name nobody, not asking who is there. */
export function endsAtLone(c: Ctx): boolean {
  const isDead = isSent(c) && c.get('lone') === null;
  return isDead && !WHO_IS_THERE.includes(askedOf(c));
}

/** What the sign-in server says of the lone session sent; one renewed is kept with the answer. */
function toldBy(signIn: SignInService, c: Ctx): Promise<Standing | null> {
  return signIn.standingOrEnded(carried(c), (renewed) => {
    passOn(c, loneLines(renewed));
  });
}

/**
 * Whose the lone session is, and whether they are in a workspace, the sign-in server asked once a request; null when
 * the browser sends none, or it names nobody.
 */
export async function loneStanding(c: Ctx): Promise<Standing | null> {
  const signIn = c.get('signIn');
  if (!signIn || !hasLone(c)) return null;
  const standing = c.get('lone') ?? (await toldBy(signIn, c));
  c.set('lone', standing);
  return standing;
}

/**
 * The answer that tells a page whom it is open for drops a lone session that names nobody; one that failed told nothing.
 *
 * @remarks
 * One the answer did not need, a kept sign-in holding the open workspace, is asked about here, so every request after
 * it does not ask again. That changes nothing in the answer: a question that fails is reported, and the session stays.
 */
export function deadDropped(reporter: ErrorReporter): MiddlewareHandler<Bound> {
  return async (c, next) => {
    await next();
    if (askedOf(c) !== SESSION || c.res.status >= 500 || !isSent(c)) return;
    await loneStanding(c).catch((error: unknown) => {
      reporter.report(error, requestFields(c));
    });
    if (!hasLone(c)) passOn(c, LONE_DROPPED);
  };
}
