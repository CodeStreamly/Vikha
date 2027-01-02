// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Invitations over HTTP (#246): `POST /api/invitations` with `{"name", "email", "role"}` invites a person and answers
 * 201 `{"member", "person": null, "link", "expires"}`, the link shown this once; `POST /api/invitations/read` with
 * `{"token"}` answers what the link opens, 200 `{"workspace": {"name"}, "name", "email", "role", "by", "expires"}`,
 * and keeps it in the browser for the sign-in that follows, so `{}` reads the one kept; `POST /api/invitations/accept`
 * lets the person signed in join with the one kept and opens the workspace, 200 `{"workspace": {"id", "name"}}`;
 * `GET /invite` is the page the link opens, the copy's own.
 *
 * @remarks
 * Only where sign-in is set up: 404 without it. Somebody not signed in joins by signing in from the invitation's page
 * (`/auth/start/<way>?page=/invite`, `startAndBack.ts`). Inviting: 400 a malformed body, 403 not allowed, 422 the
 * person is in already. An invitation that lets nobody in answers `{"error", "reason"}`: 404 `unknown`, 410 `used`,
 * `withdrawn` or `expired`, 403 `otherAddress`.
 *
 * @security reading an invitation, open to anyone who holds its token - the token comes in a body, never in an address,
 * so no log holds it, and joining takes a person proven to have the invited address
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import { INVITE_PAGE, InvitationRefused, invitationLink, type InvitationRefusal } from '../domain/invitation.ts';
import { NotAllowedError } from '../domain/members.ts';
import { givenTold } from '../domain/rolesTold.ts';
import { renewedBefore } from './addressedPerson.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { read } from './bodies.ts';
import { ACCESS_GIVEN } from './memberBodies.ts';
import { ROLE_ID } from './roleBodies.ts';
import { inviteKept, inviteLine, NO_INVITE } from './inviteCookie.ts';
import { joining } from './leftSignIns.ts';
import { loneStanding } from './loneSession.ts';
import { whereSignedIn } from './members.ts';
import { ownPage } from './pages.ts';
import { originOf } from './places.ts';
import { bodyAnswered } from './refusals.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { Services, ServedWorkspaces, Site } from './services.ts';
import { signedInPerson } from './signIn.ts';
import { cameThrough, withCookies } from './switcher.ts';
import { cameInto } from './visits.ts';

/** The largest body taken: 64 KB, a person with every project named. */
const LIMIT = 64 * 1024;

/** The copy's own page, which shows the invitation at its address. */
const PAGE = { path: '/index.html', what: 'page for an invitation' };

/** Whom an invitation is for, and the access they are given; null for one sent a link again, who keeps theirs. */
const INVITE = z
  .object({
    name: z.string().trim().min(1).max(200),
    email: z.email().max(320),
    given: z
      .object({ role: ROLE_ID.refine((role) => role !== 'owner'), access: ACCESS_GIVEN })
      .strict()
      .nullable(),
  })
  .strict();

/** The link's token; none reads the invitation the browser keeps. */
const READ = z.object({ token: z.string().min(1).max(200).optional() }).strict();

/** The status each refusal is answered with. */
const STATUS: Readonly<Record<InvitationRefusal, number>> = {
  unknown: 404,
  used: 410,
  withdrawn: 410,
  expired: 410,
  otherAddress: 403,
};

/** This second of the epoch as the page reads a moment. */
function momentOf(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

/** The answer over an invitation, or why it lets nobody in, with the cookies a refusal for that reason sets. */
export async function orRefusedInvitation(
  c: Ctx,
  answer: () => Promise<Response>,
  cookiesOf: (why: InvitationRefusal) => readonly string[] = () => [],
): Promise<Response> {
  try {
    return await answer();
  } catch (error: unknown) {
    if (!(error instanceof InvitationRefused)) throw error;
    const refused = json(c, STATUS[error.why], { error: error.message, reason: error.why });
    return withCookies(refused, cookiesOf(error.why));
  }
}

/** The answer over the link's invitation: the browser keeps only one that may still let somebody in. */
function orRefused(c: Ctx, answer: () => Promise<Response>): Promise<Response> {
  return orRefusedInvitation(c, answer, (why) => (why === 'otherAddress' ? [] : [NO_INVITE]));
}

/** The token of the invitation the browser keeps. */
function keptToken(c: Ctx): string {
  const token = inviteKept(c);
  if (token === null) throw new InvitationRefused('unknown');
  return token;
}

/**
 * The person invited by the one signed in, and their link.
 *
 * @remarks
 * A lone session beside is asked about first, as an add does (`switcher.ts`): it decides which address the link names.
 * So are the roles: nothing is read once the person is invited, and the link, shown this once, is not lost for it.
 */
function invited(c: Ctx): Promise<Response> {
  return bodyAnswered(c, { limit: LIMIT, forbidding: NotAllowedError }, async (text) => {
    await loneStanding(c);
    const { invitations, team } = servicesIn(c);
    const [invitee, roles] = [read(INVITE, text), await team.roles()];
    const sent = await invitations.invite(signedInPerson(c), invitee);
    const member = { ...sent.member, ...givenTold(roles, sent.member) };
    const link = invitationLink(originOf(c, sent.address), sent.token);
    return json(c, 201, { member, person: null, link, expires: momentOf(sent.expiresAt) });
  });
}

/** What the link opens, kept in the browser from now on. */
function opened(c: Ctx, { invitations }: Services): Promise<Response> {
  return bodyAnswered(c, { limit: LIMIT, forbidding: null }, (text) => {
    const given = read(READ, text).token;
    return orRefused(c, async () => {
      const token = given ?? keptToken(c);
      const { workspace, name, email, role, by, expiresAt } = await invitations.open(token);
      const shown = { workspace: { name: workspace.name }, name, email, role, by, expires: momentOf(expiresAt) };
      return withCookies(json(c, 200, shown), [inviteLine(token)]);
    });
  });
}

/**
 * The person signed in let in by the invitation the browser keeps, its workspace opened under the sign-in they came
 * through, as an accept from the list opens it (`leftSignIns.ts` → `joining`).
 */
function accepted(c: Ctx, { invitations, reporter }: Services, served: ServedWorkspaces): Promise<Response> {
  return orRefused(c, async () => {
    const token = keptToken(c);
    if (c.get('signedInBy')?.way.kind === 'name') throw new InvitationRefused('otherAddress');
    const { email } = signedInPerson(c);
    const { workspace } = await invitations.join(token, email);
    await cameInto(served, workspace, email);
    const opened = await joining(c, { checked: renewedBefore(c), reporter }, { by: cameThrough(c), workspace });
    return withCookies(json(c, 200, { workspace }), [...opened, NO_INVITE]);
  });
}

/**
 * The invitation's page, reading one and joining with it: before the request's workspace is found, since whoever joins
 * is not in it yet, and at its address would be refused there.
 */
export function joiningRoutes(app: Hono<Bound>, served: ServedWorkspaces, site: Site): void {
  const services = served.first();
  app.get(INVITE_PAGE, (c) => ownPage(c, site, PAGE));
  app.post('/api/invitations/read', (c) => whereSignedIn(c, () => opened(c, services)));
  app.post('/api/invitations/accept', (c) => whereSignedIn(c, () => accepted(c, services, served)));
}

/** Inviting a person, behind the rights guard. */
export function invitationRoutes(app: Hono<Bound>): void {
  app.post('/api/invitations', (c) => whereSignedIn(c, () => invited(c)));
}
