// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name over HTTP: `POST /api/who` with `{"name": "..."}` enters as the person
 * by that name, who owns a workspace of their own (#379, `application/entry.ts`), and opens it; none is opened for one in
 * more than one workspace, who picks from the page's list (#388, `arriving.ts`).
 *
 * @remarks
 * The session names the person entered, and signing out forgets them. Entering by another name adds the workspace it
 * opens to the browser's list under that name, beside the others it keeps (`signIns.ts`).
 * Offered only on a local copy, every host name it answers local (`hosts.ts`), whether Google sign-in is set up or not:
 * there `/api/session` lists the way `name` beside the sign-in's ways, and the session guard lets the person entered
 * through (`signIn.ts`). On a copy that answers a public name `/api/who` answers 404, and a copy without sign-in answers nothing but a refusal: a copy on the
 * internet signs in with Google only. The name is kept in a cookie the page cannot read: no password and no secret,
 * the machine is the lock. The name is kept with the copy's mark of it (`NameMarks`), so it holds only in the copy that
 * took it: a copy installed anew at the address asks again (#371). A name kept in `vikha_who` before a browser kept several
 * sign-ins carries no mark and is no sign-in; signing out still drops it. Answers of `POST /api/who`: 200 with the person, 400 a body that is not a name, 403 a copy with no
 * workspace for the name, 404 not local.
 *
 * At a workspace's own address (`places.ts`) only a name already in that workspace enters, into it: any other gets
 * 403, and nothing is kept or made for it.
 */
import type { MemberRights } from '@vikha/domain';
import type { Hono, MiddlewareHandler } from 'hono';
import { NAME_WAY } from '../application/entry.ts';
import type { KeptName } from '../application/signInPorts.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { arriving } from './arriving.ts';
import { mailboxOf } from '../domain/enteredNames.ts';
import { NotAllowedError } from '../domain/members.ts';
import { whoEnters } from './bodies.ts';
import { bare, cookie } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import { bodyAnswered } from './refusals.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import { chosenSignIn, keptSignIns, leavingLines, nowOf, signInOf, slotFor } from './signIns.ts';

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

/** A person as the page is told them: their address, null when they entered by name (#377), and their own rights. */
type Told<P> = Omit<P, 'email'> & { readonly email: string | null; readonly rights: MemberRights | null };

/**
 * The person as the page is told them, with what they may do in this workspace, as their own row of its access has it:
 * null for one who is not in it.
 *
 * @security the rights are of the person told alone - one who may not see the people is told nobody else's
 */
export async function toldOf<P extends { readonly email: string }>(
  { team }: Pick<Services, 'team'>,
  person: P,
): Promise<Told<P>> {
  const member = await team.memberOf(person.email);
  const rights = member === null ? null : { role: member.role, access: member.access, state: member.state };
  return { ...person, email: mailboxOf(person.email), rights };
}

/** The person entering by this name: at a workspace's address only one already in it, elsewhere anyone. */
async function enteredAs(
  c: Ctx,
  { services, served }: { services: Services; served: ServedWorkspaces },
  name: string,
): Promise<KeptName> {
  const at = c.get('at');
  if (at === undefined) return services.entry.enter(name);
  const known = await services.entry.viewer(name);
  if (known === null || (await served.switcher.memberIn(at.id, known.email)) === null) {
    throw new NotAllowedError('This name is not in the workspace at this address');
  }
  return known;
}

/**
 * The person entered, kept, with a workspace of their own (#379), the one they are served from kept under their name
 * and opened, unless they are to choose one; 400 for a body that is not a name, 403 when the copy has no workspace for
 * them.
 */
async function entered(c: Ctx, at: { services: Services; served: ServedWorkspaces }, text: string): Promise<Response> {
  const { name, email } = await enteredAs(c, at, whoEnters(text));
  const own = await at.served.forPerson(email, c.get('at')?.id ?? null);
  const person = await own.entry.viewer(name);
  if (person === null) throw new NotAllowedError('This copy has no workspace for this name');
  const workspace = own.workspace.held();
  const way = { kind: 'name', name, mark: at.services.names.mark(name) } as const;
  const signIn = { slot: slotFor('name', name), at: nowOf(c), way, entered: [] };
  const opened = workspace === null ? null : { id: workspace.id, name: workspace.name };
  const answer = json(c, 200, { person: await toldOf(own, person) });
  const arrival = { email, signIn, workspace: opened, isAtStart: true };
  const lines = await arriving(c, { served: at.served, reporter: own.reporter }, arrival);
  for (const line of lines) answer.headers.append('Set-Cookie', line);
  return answer;
}

/** A copy without sign-in that answers a public name refuses every request but its health. */
function localOnly(): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (signInOf(c) !== null || isLocalCopy(c) || c.req.path === '/health') return next();
    return json(c, 403, { error: NOT_HERE });
  };
}

/** The Set-Cookie lines that forget who entered by name: the name the request goes through, and one kept before. */
export function forgottenLines(c: Ctx): string[] {
  return [...leavingLines(chosenSignIn(c, keptSignIns(c))?.by ?? null), FORGOTTEN];
}

/** The way out of a copy without sign-in: who entered by name is forgotten. */
export function leftByName(c: Ctx): Response {
  return bare(c, { status: 204, cookies: forgottenLines(c) });
}

/** Entering by name, and the refusal off its machine of a copy without sign-in. */
export function whoRoutes(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  app.use(localOnly());
  app.post('/api/who', (c) => {
    if (!isLocalCopy(c)) return json(c, 404, { error: 'Not Found' });
    const forbidding = NotAllowedError;
    return bodyAnswered(c, { limit: LIMIT, forbidding }, (text) => entered(c, { services, served }, text));
  });
}
