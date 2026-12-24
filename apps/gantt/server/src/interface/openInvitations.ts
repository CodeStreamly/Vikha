// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations that wait for the accounts a browser is signed in with (#388).
 *
 * @remarks
 * `GET /api/invitations` lists them, 200
 * `{"invitations": [{"workspace": {"id", "name"}, "logo", "by", "email"}]}`: each with the workspace's icon (null:
 * none), who sent it and the address it is for. `POST /api/invitations/accept-open` with
 * `{"workspace": "<id>", "email": "<address>"}` lets the account of that address in and opens the workspace, 200
 * `{"workspace": {"id", "name"}, "url"}`, the `url` as a switch answers it.
 *
 * Neither asks for a workspace: an account in none is who they are for. A name entered on the copy's own machine
 * proves no address, so it has no invitation and accepts none. Answers besides: 404 where the copy has no sign-in; 401
 * nobody signed in; 400 a malformed body; as an invitation's link is refused (`invitations.ts`), 404 `unknown`, 410
 * `used`, `withdrawn` or `expired`, and 403 `otherAddress` when no account of this browser proves the address.
 *
 * @security joining a workspace without the invitation's link - only the address a live session's account proves,
 * vouched for by its provider, finds an invitation or uses one up, never an address the browser says
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import type { InvitationService } from '../application/invitations.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import type { Entered } from '../application/workspacePorts.ts';
import { InvitationRefused, type Invitation } from '../domain/invitation.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { read } from './bodies.ts';
import { cookieOf } from './cookies.ts';
import { orRefusedInvitation } from './invitations.ts';
import { reentering } from './leftSignIns.ts';
import { whereSignedIn } from './members.ts';
import { urlField } from './places.ts';
import { bodyAnswered } from './refusals.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import {
  carried,
  doorsOf,
  hasLegacy,
  keptSignIns,
  OPEN,
  openLine,
  personBy,
  renewedLines,
  renewedWay,
  type Doors,
} from './signIns.ts';
import { withCookies } from './switcher.ts';
import { cameInto } from './visits.ts';

/** The largest body taken: 1 KB. */
const LIMIT = 1024;

/** The invitation to accept: the workspace it leads into, and the address it is for. */
const ACCEPT = z.object({ workspace: z.string().min(1).max(64), email: z.email().max(320) }).strict();

/** One of the browser's sign-ins, live now: as kept (null: the session kept before), and the address it proves. */
interface Live {
  readonly by: KeptSignIn | null;
  /** The address the account proves, in lower case; null for a name, which proves none. */
  readonly proves: string | null;
  /** The Set-Cookie lines that keep its session when it was renewed on the way. */
  readonly lines: readonly string[];
}

/** The sign-in when it is live, its account's address when it is an account's; none when it names nobody now. */
async function liveBy(c: Ctx, doors: Doors, signIn: KeptSignIn): Promise<Live[]> {
  const { way } = signIn;
  if (way.kind === 'name') {
    return (await personBy(c, way, doors)) === null ? [] : [{ by: signIn, proves: null, lines: [] }];
  }
  const known = await doors.signIn?.account(way.session);
  if (!known) return [];
  const { person, renewed } = known;
  const lines = renewed === null ? [] : renewedLines(signIn, renewed, cookieOf(c, OPEN));
  return [{ by: { ...signIn, way: renewedWay(way, renewed) }, proves: person.email.toLowerCase(), lines }];
}

/** The session the browser kept before it kept several, when it is live. */
async function liveBefore(c: Ctx, { signIn }: Doors): Promise<Live[]> {
  const known = hasLegacy(c) ? await signIn?.account(carried(c)) : null;
  if (!known) return [];
  const lines = known.renewed === null ? [] : renewedLines(null, known.renewed);
  return [{ by: null, proves: known.person.email.toLowerCase(), lines }];
}

/** Every sign-in of the browser that is live, the session it kept before last. */
async function liveIn(c: Ctx, doors: Doors): Promise<Live[]> {
  const each = await Promise.all(keptSignIns(c).map((signIn) => liveBy(c, doors, signIn)));
  return [...each.flat(), ...(await liveBefore(c, doors))];
}

/** `GET /api/invitations`: what waits for the addresses these sign-ins prove, each address asked about once. */
async function listed(c: Ctx, { invitations }: Services, live: readonly Live[]): Promise<Response> {
  const proven = new Set(live.flatMap(({ proves }) => (proves === null ? [] : [proves])));
  const waiting = await Promise.all([...proven].map((email) => invitations.openTo(email)));
  return json(c, 200, { invitations: waiting.flat() });
}

/** The copy's workspaces, and the browser's live sign-ins. */
interface Browsing {
  readonly served: ServedWorkspaces;
  readonly live: readonly Live[];
}

/**
 * The lines that open the workspace under this sign-in, moved out of any other of the browser's that had entered it.
 */
async function openedUnder(
  c: Ctx,
  { served, live }: Browsing,
  { by, workspace }: { readonly by: KeptSignIn | null; readonly workspace: Entered },
): Promise<readonly string[]> {
  if (by === null) return [openLine(workspace.id)];
  const renewed = new Map(live.map((one) => [one.by?.slot, one.by]));
  const held = keptSignIns(c).map((signIn) => renewed.get(signIn.slot) ?? signIn);
  return reentering(c, { held, reporter: served.first().reporter }, { signIn: by, workspace });
}

/**
 * The invitation used up by the first of these sign-ins that proves its address, and which one that is.
 *
 * @throws InvitationRefused when none proves the address, or no such invitation is open; nothing is used up then.
 */
async function joinedThrough(
  invitations: InvitationService,
  { workspace, email }: z.infer<typeof ACCEPT>,
  live: readonly Live[],
): Promise<{ readonly by: KeptSignIn | null; readonly invitation: Invitation }> {
  const through = live.find(({ proves }) => proves === email.toLowerCase());
  if (through === undefined) throw new InvitationRefused('otherAddress');
  return { by: through.by, invitation: await invitations.joinOpen(workspace, email) };
}

/** `POST /api/invitations/accept-open`: the account that proves the address let in, its workspace opened under it. */
function accepted(c: Ctx, { invitations }: Services, { served, live }: Browsing): Promise<Response> {
  return bodyAnswered(c, { limit: LIMIT, forbidding: null }, (text) => {
    const asked = read(ACCEPT, text);
    return orRefusedInvitation(c, async () => {
      const { by, invitation } = await joinedThrough(invitations, asked, live);
      const { workspace, email } = invitation;
      await cameInto(served, workspace, email);
      const place = await served.switcher.memberIn(workspace.id, email);
      const answer = json(c, 200, { workspace, ...urlField(c, place?.address ?? null) });
      return withCookies(answer, await openedUnder(c, { served, live }, { by, workspace }));
    });
  });
}

/**
 * What the browser's live sign-ins are answered, 401 when none is live.
 *
 * @remarks
 * Every session renewed on the way is kept, whatever the answer; a line the answer writes for the same sign-in wins.
 */
async function forLive(c: Ctx, doors: Doors, answer: (live: readonly Live[]) => Promise<Response>): Promise<Response> {
  const live = await liveIn(c, doors);
  if (live.length === 0) return json(c, 401, { error: 'Sign in first' });
  const answered = await answer(live);
  const written = answered.headers.getSetCookie();
  answered.headers.delete('Set-Cookie');
  return withCookies(answered, [...live.flatMap(({ lines }) => lines), ...written]);
}

/**
 * The invitations that wait for the browser's accounts, before the request's workspace is found: they may have none.
 */
export function openInvitationRoutes(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  const path = '/api/invitations';
  app.get(path, (c) => whereSignedIn(c, () => forLive(c, doorsOf(c, services), (live) => listed(c, services, live))));
  app.post(`${path}/accept-open`, (c) =>
    whereSignedIn(c, () => forLive(c, doorsOf(c, services), (live) => accepted(c, services, { served, live }))),
  );
}
