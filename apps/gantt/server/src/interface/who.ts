// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name over HTTP: `POST /api/who` with `{"name": "..."}` enters as its owner.
 *
 * @remarks
 * The session names the person entered, and signing out forgets them. Entering by another name adds the workspace it
 * opens to the browser's list under that name, beside the others it keeps (`signIns.ts`).
 * Offered only on a local copy, every host name it answers local (`hosts.ts`), whether Google sign-in is set up or not:
 * there `/api/session` lists the way `name` beside the sign-in's ways, and the session guard lets the person entered
 * through (`signIn.ts`). On a copy that answers a public name `/api/who` answers 404, and a copy without sign-in answers nothing but a refusal: a copy on the
 * internet signs in with Google only. The name is kept in a cookie the page cannot read: no password and no secret,
 * the machine is the lock; a browser that entered before it kept several sign-ins keeps its name in `vikha_who`. Answers of `POST /api/who`: 200 with the person, 400 a body that is not a name, 404 not
 * local.
 */
import type { Hono, MiddlewareHandler } from 'hono';
import { NAME_WAY, type EntryService } from '../application/entry.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { NotAllowedError } from '../domain/members.ts';
import { whoEnters } from './bodies.ts';
import { bare, cookie, cookieOf } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import { bodyAnswered } from './refusals.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import { chosenSignIn, enteringLines, keptSignIns, leavingLines, OPEN, slotFor } from './signIns.ts';

/** The cookie that keeps the name of the person entered. */
const WHO = 'vikha_who';

/** The largest body taken: 1 KB. */
const LIMIT = 1024;

/** The Set-Cookie line that forgets the person entered. */
export const FORGOTTEN = cookie(WHO, '', { path: '/', seconds: 0 });

/** The answer to a request a copy without sign-in gets on a public host name. */
const NOT_HERE = 'This copy has no sign-in set up, so it opens only on its own machine';

/** The ways the copy offers: the sign-in's, and entering by name on a local copy. */
export function waysHere(c: Ctx, signIn: readonly string[]): string[] {
  return isLocalCopy(c) ? [...signIn, NAME_WAY] : [...signIn];
}

/** The name the browser keeps for the person entered; null on a copy that is not local or without the cookie. */
function nameKept(c: Ctx): string | null {
  const sent = cookieOf(c, WHO) ?? '';
  return sent === '' || !isLocalCopy(c) ? null : Buffer.from(sent, 'base64url').toString();
}

/** The person entered by name as the guard and the routes know a person; null when nobody entered here. */
export async function namedSignedIn(c: Ctx, entry: EntryService): Promise<SignedIn | null> {
  const name = nameKept(c);
  return name === null ? null : entry.signedIn(name);
}

/**
 * The person entered, the workspace they are served from kept under their name and opened; 400 for a body that is not
 * a name, 403 for a copy that has no room.
 */
async function entered(c: Ctx, at: { services: Services; served: ServedWorkspaces }, text: string): Promise<Response> {
  const name = whoEnters(text);
  const person = await at.services.entry.enter(name);
  const workspace = (await at.served.forPerson(person.email, cookieOf(c, OPEN) ?? null)).workspace.held();
  const signIn = { slot: slotFor('name', name), way: { kind: 'name', name } as const, entered: [] };
  const opened = workspace === null ? null : { id: workspace.id, name: workspace.name };
  const lines = enteringLines(keptSignIns(c), signIn, opened);
  const answer = json(c, 200, { person });
  for (const line of lines) answer.headers.append('Set-Cookie', line);
  return answer;
}

/** A copy without sign-in that answers a public name refuses every request but its health. */
function localOnly(): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (isLocalCopy(c) || c.req.path === '/health') return next();
    return json(c, 403, { error: NOT_HERE });
  };
}

/** The Set-Cookie lines that forget who entered by name: the name the request goes through, and one kept before. */
export function forgottenLines(c: Ctx): string[] {
  return [...leavingLines(chosenSignIn(c, keptSignIns(c))?.by ?? null), FORGOTTEN];
}

/** The way out, and the refusal off the machine, in a copy without sign-in. */
function withoutSignIn(app: Hono<Bound>): void {
  app.use(localOnly());
  app.post('/api/sign-out', (c) => bare(c, { status: 204, cookies: forgottenLines(c) }));
}

/** Entering by name; in a copy without sign-in also its way out and its refusal off the machine. */
export function whoRoutes(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  if (services.signIn === null) withoutSignIn(app);
  app.post('/api/who', (c) => {
    if (!isLocalCopy(c)) return json(c, 404, { error: 'Not Found' });
    const forbidding = NotAllowedError;
    return bodyAnswered(c, { limit: LIMIT, forbidding }, (text) => entered(c, { services, served }, text));
  });
}
