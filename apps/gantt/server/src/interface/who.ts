// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name over HTTP: `POST /api/who` with `{"name": "..."}` enters as the person
 * by that name (#379, `application/entry.ts`), and opens their workspace; none is opened for one in more than one, who
 * picks from the page's list (#388, `arriving.ts`), nor for a name in none, which the session then tells so (#386).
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
 * sign-ins carries no mark and is no sign-in; signing out still drops it. Answers of `POST /api/who`: 200 with the person (their name alone, in no workspace), 400 a body that is not
 * a name, 404 not local.
 *
 * At a workspace's own address (`places.ts`) only a name already in that workspace enters, into it: any other gets
 * 403, and nothing is kept or made for it. A workspace entered by its owner's account alone (`nameWay.ts`, #768) is no
 * name's: there every name gets 403 with `reason: "account-only"`, and so does, at the copy's own address, a name that
 * is in such workspaces alone.
 */
import type { MemberRights, WorkspaceMember } from '@vikha/domain';
import type { Hono, MiddlewareHandler } from 'hono';
import type { KeptName } from '../application/signInPorts.ts';
import type { TeamAccess } from '../application/teamAccess.ts';
import type { Entered } from '../application/workspacePorts.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { arriving } from './arriving.ts';
import { mailboxOf } from '../domain/enteredNames.ts';
import { NotAllowedError } from '../domain/members.ts';
import { givenTold, rolesSeen, type GivenTold, type RoleTold } from '../domain/rolesTold.ts';
import { whoEnters } from './bodies.ts';
import { bare, cookie } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import { ACCOUNT_ONLY, isNameWay } from './nameWay.ts';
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

/** That the person makes projects; for one who does not, whom to ask: absent where nobody here is to be asked. */
interface NewProjects {
  readonly newProjects?: true;
  /** The ids on the plan of the people of the team who make projects. */
  readonly projectMakers?: readonly string[];
}

/** What the person told may do: their role, what was set by hand, whether they are in, and what they were given. */
type RightsTold = MemberRights & GivenTold;

/** The person's rights, null for one who is not in the workspace, and the roles kept there that they are told of. */
interface PlaceTold {
  readonly rights: RightsTold | null;
  readonly roles: readonly RoleTold[];
}

/** A person as the page is told them: their address, null when they entered by name (#377), and their own place. */
type Told<P> = Omit<P, 'email'> & { readonly email: string | null } & PlaceTold & NewProjects;

/**
 * The person's place in the workspace, as their own row of its access has it.
 *
 * @security the roles of the workspace - all of them to who sees its roles or settings, else the person's own alone
 */
async function placeOf(team: TeamAccess, member: WorkspaceMember | null, email: string): Promise<PlaceTold> {
  if (member === null) return { rights: null, roles: [] };
  const [roles, held] = [await team.roles(), await team.rightsOf(member, email)];
  const { role, access, state } = member;
  return { rights: { role, access, state, ...givenTold(roles, member) }, roles: rolesSeen(roles, [member], held) };
}

/**
 * Whether the person makes projects, or who does.
 *
 * @security the people of the team who make projects - told to one who is in the workspace, never to a client of it
 */
async function makingOf(team: TeamAccess, member: WorkspaceMember | null, email: string): Promise<NewProjects> {
  if (member?.state !== 'active') return {};
  const held = await team.rightsOf(member, email);
  if (held.may('plan', 'create')) return { newProjects: true };
  return !held.isClient ? { projectMakers: await team.projectMakers() } : {};
}

/**
 * The person as the page is told them, with what they may do in this workspace, as their own row of its access has it:
 * null for one who is not in it; and whether they make projects, or who does.
 *
 * @security the rights are of the person told alone - one who may not see the people is told nobody else's
 */
export async function toldOf<P extends { readonly email: string }>(
  { team }: Pick<Services, 'team'>,
  person: P,
): Promise<Told<P>> {
  const member = await team.memberOf(person.email);
  const place = await placeOf(team, member, person.email);
  return { ...person, email: mailboxOf(person.email), ...place, ...(await makingOf(team, member, person.email)) };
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

/** Why this name enters nothing here, where an account alone does: this workspace, or each one it is in; null else. */
async function shutTo(
  c: Ctx,
  { services, served }: { services: Services; served: ServedWorkspaces },
  name: string,
): Promise<string | null> {
  if (!(await isNameWay(c, served))) return 'This workspace is entered with Google';
  const isShut = c.get('at') === undefined && (await services.entry.isShut(name));
  return isShut ? 'What this name was in is entered with Google' : null;
}

/** What the answer tells of whoever entered, and the workspace it opens for them: none to a name that is not in it. */
async function opening(
  own: Services,
  { name, email }: KeptName,
): Promise<{ readonly told: unknown; readonly workspace: Entered | null }> {
  const person = await own.entry.viewer(name);
  if (person === null) return { told: { name, email: mailboxOf(email) }, workspace: null };
  const held = own.workspace.held();
  const workspace = held === null ? null : { id: held.id, name: held.name };
  return { told: await toldOf(own, person), workspace };
}

/**
 * The person entered, kept, the workspace they are served from kept under their name and opened, unless they are in
 * none or are to choose one; 400 for a body that is not a name, 403 for a name where an account alone enters.
 */
async function entered(c: Ctx, at: { services: Services; served: ServedWorkspaces }, text: string): Promise<Response> {
  const typed = whoEnters(text);
  const shut = await shutTo(c, at, typed);
  if (shut !== null) return json(c, 403, { error: shut, reason: ACCOUNT_ONLY });
  const known = await enteredAs(c, at, typed);
  const { name, email } = known;
  const own = await at.served.forPerson(email, c.get('at')?.id ?? null);
  const way = { kind: 'name', name, mark: at.services.names.mark(name) } as const;
  const signIn = { slot: slotFor('name', name), at: nowOf(c), way, entered: [] };
  const { told, workspace } = await opening(own, known);
  const answer = json(c, 200, { person: told });
  const arrival = { email, signIn, workspace, isAtStart: true };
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
