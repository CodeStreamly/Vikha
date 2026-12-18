// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name over HTTP: `POST /api/who` with `{"name": "..."}` enters as its owner,
 * the session names the person entered, and signing out forgets them.
 *
 * @remarks
 * Offered only on a local copy, every host name it answers local (`hosts.ts`), whether Google sign-in is set up or not:
 * there `/api/session` lists the way `name` beside the sign-in's ways, and the session guard lets the person entered
 * through (`signIn.ts`). On a copy that answers a public name `/api/who` answers 404, and a copy without sign-in answers nothing but a refusal: a copy on the
 * internet signs in with Google only. The name is kept in a cookie the page cannot read: no password and no secret,
 * the machine is the lock. Answers of `POST /api/who`: 200 with the person, 400 a body that is not a name, 404 not
 * local.
 */
import type { Hono, MiddlewareHandler } from 'hono';
import { NAME_WAY, type EntryService } from '../application/entry.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { NotAllowedError } from '../domain/members.ts';
import { whoEnters } from './bodies.ts';
import { bare, cookie, cookieOf, KEPT } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import { bodyAnswered } from './refusals.ts';
import type { Services } from './services.ts';

/** The cookie that keeps the name of the person entered. */
const WHO = 'vikha_who';

/** The largest body taken: 1 KB. */
const LIMIT = 1024;

/** The Set-Cookie line that forgets the person entered. */
export const FORGOTTEN = cookie(WHO, '', { path: '/', seconds: 0 });

/** The answer to a request a copy without sign-in gets on a public host name. */
const NOT_HERE = 'This copy has no sign-in set up, so it opens only on its own machine';

/** The Set-Cookie line that keeps this name, written in base64url so any name is a cookie's value. */
function keptAs(name: string): string {
  return cookie(WHO, Buffer.from(name).toString('base64url'), { path: '/', seconds: KEPT });
}

/** The ways the copy offers: the sign-in's, and entering by name on a local copy. */
export function waysHere(c: Ctx, signIn: readonly string[]): string[] {
  return isLocalCopy(c) ? [...signIn, NAME_WAY] : [...signIn];
}

/** The name the browser keeps for the person entered; null on a copy that is not local or without the cookie. */
function nameKept(c: Ctx): string | null {
  const sent = cookieOf(c, WHO) ?? '';
  return sent === '' || !isLocalCopy(c) ? null : Buffer.from(sent, 'base64url').toString();
}

/** The person entered by name, as the page is told; null when nobody entered here, or in an empty copy. */
export async function namedPerson(c: Ctx, entry: EntryService): Promise<Awaited<ReturnType<EntryService['viewer']>>> {
  const name = nameKept(c);
  return name === null ? null : entry.viewer(name);
}

/** The person entered by name as the guard and the routes know a person; null when nobody entered here. */
export async function namedSignedIn(c: Ctx, entry: EntryService): Promise<SignedIn | null> {
  const name = nameKept(c);
  return name === null ? null : entry.signedIn(name);
}

/** The person entered with their cookie set; 400 for a body that is not a name, 403 for a copy that has no room. */
async function entered(c: Ctx, entry: EntryService, text: string): Promise<Response> {
  const name = whoEnters(text);
  const answer = json(c, 200, { person: await entry.enter(name) });
  answer.headers.append('Set-Cookie', keptAs(name));
  return answer;
}

/** A copy without sign-in that answers a public name refuses every request but its health. */
function localOnly(): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (isLocalCopy(c) || c.req.path === '/health') return next();
    return json(c, 403, { error: NOT_HERE });
  };
}

/** Who entered, and the way out, in a copy without sign-in. */
function withoutSignIn(app: Hono<Bound>, services: Services): void {
  const { entry, workspace } = services;
  app.use(localOnly());
  app.get('/api/session', async (c) => {
    const person = await namedPerson(c, entry);
    const answer = { ways: waysHere(c, []), empty: workspace.isEmpty() };
    return person === null ? json(c, 401, { error: 'Enter first', ...answer }) : json(c, 200, { person, ...answer });
  });
  app.post('/api/sign-out', (c) => bare(c, { status: 204, cookies: [FORGOTTEN] }));
}

/** Entering by name; in a copy without sign-in also its session, its way out and its refusal off the machine. */
export function whoRoutes(app: Hono<Bound>, services: Services): void {
  if (services.signIn === null) withoutSignIn(app, services);
  app.post('/api/who', (c) => {
    if (!isLocalCopy(c)) return json(c, 404, { error: 'Not Found' });
    return bodyAnswered(c, { limit: LIMIT, forbidding: NotAllowedError }, (text) => entered(c, services.entry, text));
  });
}
