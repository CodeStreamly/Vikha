// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-ins a browser keeps (#245), one cookie each, `vikha_in_<slot>`.
 *
 * @remarks
 * Each holds its way (a name typed on a local copy, or an account's session) and the workspaces entered with it;
 * `vikha_workspace` names the workspace open. A request is served through the sign-in that entered the open
 * workspace, else through the session a browser kept before (`vikha_access`, `vikha_refresh`), else through the first
 * it keeps. A name holds only with the copy's mark of it, so a copy installed anew does not take another's (#371).
 *
 * One slot per name and per account (a hash of it), so signing in with an account again replaces its session and two
 * cookies never hold one refresh token, which the sign-in server would take as stolen once one of them renews it. A
 * cookie's value is base64url JSON, checked here; one that is not is no sign-in. What a cookie says is only what the
 * browser was told: the person comes from the session's tokens checked with the sign-in server, or from a name typed
 * on a local copy, and every workspace is checked against them on the server (`requestWorkspace.ts`, `switcher.ts`).
 *
 * @security every request - the person comes from a checked session or a local copy's name, never from a cookie's word
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { EntryService } from '../application/entry.ts';
import type { Carried, SignInService } from '../application/signIn.ts';
import type { NameMarks, Session, SignedIn } from '../application/signInPorts.ts';
import { KEPT } from '../common/kept.ts';
import { isSameMark } from '../common/sameMark.ts';
import { enteredWith, type KeptSignIn, type SignInWay } from '../application/switcher.ts';
import type { Entered } from '../application/workspacePorts.ts';
import type { Ctx } from './answering.ts';
import { cookie, cookieOf, jsonIn } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import type { Services } from './services.ts';

/** The cookie that names the workspace a browser has open. */
export const OPEN = 'vikha_workspace';

/** The start of a kept sign-in's cookie's name. */
const PREFIX = 'vikha_in_';

/** A kept sign-in's cookie in a Cookie header, its slot (`n` or `a` and twenty hex digits) and its value caught. */
const KEPT_COOKIE = /(?:^|;)\s*vikha_in_([an][0-9a-f]{20})=([^;]*)/gu;

/** What the pattern catches of a kept sign-in's cookie: the whole, its slot and its value. */
const CAUGHT = z.tuple([z.string(), z.string(), z.string()]);

/** A kept sign-in's cookie's value, once read. */
const KEPT_SIGN_IN = z
  .object({
    way: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('name'), name: z.string().min(1).max(200), mark: z.string().min(1).max(64) }).strict(),
      z
        .object({
          kind: z.literal('account'),
          session: z.object({ access: z.string().min(1).max(4096), refresh: z.string().min(1).max(1024) }).strict(),
          email: z.string().max(320),
        })
        .strict(),
    ]),
    entered: z.array(z.object({ id: z.string().max(64), name: z.string().max(200) }).strict()).max(50),
  })
  .strict();

/** The Set-Cookie lines that keep a session the way a browser kept it before it kept several. */
function legacyLines(session: Session): string[] {
  return [
    cookie('vikha_access', session.access, { path: '/', seconds: KEPT }),
    cookie('vikha_refresh', session.refresh, { path: '/', seconds: KEPT }),
  ];
}

/** What the request carries of a session kept the way a browser kept it before it kept several. */
export function carried(c: Ctx): Carried {
  return { access: cookieOf(c, 'vikha_access'), refresh: cookieOf(c, 'vikha_refresh') };
}

/** The slot of a name, or of an account by its id at the sign-in server. */
export function slotFor(kind: SignInWay['kind'], key: string): string {
  const hash = createHash('sha256').update(`${kind}:${key}`).digest('hex');
  return `${kind.charAt(0)}${hash.slice(0, 20)}`;
}

/** The sign-ins the browser keeps, by slot; a cookie that is not one, in its name or its value, is no sign-in. */
export function keptSignIns(c: Ctx): KeptSignIn[] {
  const header = c.req.header('Cookie');
  if (header === undefined) return [];
  const kept = [...header.matchAll(KEPT_COOKIE)].flatMap((match) => {
    const [, slot, value] = CAUGHT.parse([...match]);
    const read = jsonIn(value);
    const parsed = read.ok ? KEPT_SIGN_IN.safeParse(read.value) : null;
    return parsed?.success === true ? [{ slot, ...parsed.data }] : [];
  });
  return kept.sort((one, other) => one.slot.localeCompare(other.slot));
}

/** The Set-Cookie line that keeps this sign-in. */
export function signInLine(signIn: KeptSignIn): string {
  const value = Buffer.from(JSON.stringify({ way: signIn.way, entered: signIn.entered })).toString('base64url');
  return cookie(`${PREFIX}${signIn.slot}`, value, { path: '/', seconds: KEPT });
}

/** The Set-Cookie line that drops the sign-in in this slot. */
function droppedLine(slot: string): string {
  return cookie(`${PREFIX}${slot}`, '', { path: '/', seconds: 0 });
}

/** The Set-Cookie line that opens this workspace (none: forgets which was open). */
export function openLine(id: string | null): string {
  return cookie(OPEN, id ?? '', { path: '/', seconds: id === null ? 0 : KEPT });
}

/** The sign-in a request goes through (null: the session kept before), and the workspace it asks for. */
interface Chosen {
  readonly by: KeptSignIn | null;
  readonly asked: string | null;
}

/** Whether the browser sends a session kept the way it was before it kept several. */
export function hasLegacy(c: Ctx): boolean {
  return ['vikha_access', 'vikha_refresh'].some((name) => (cookieOf(c, name) ?? '') !== '');
}

/** The sign-in the request goes through, and the workspace it asks for; null when the browser keeps none. */
export function chosenSignIn(c: Ctx, kept: readonly KeptSignIn[]): Chosen | null {
  const open = cookieOf(c, OPEN) ?? null;
  const by = kept.find((signIn) => signIn.entered.some((entered) => entered.id === open));
  if (by !== undefined) return { by, asked: open };
  if (hasLegacy(c)) return { by: null, asked: open };
  const [first] = kept;
  return first === undefined ? null : { by: first, asked: open ?? first.entered[0]?.id ?? null };
}

/**
 * What signing a request's person in needs: the sign-in server (none on a copy without it), entering by name, and the
 * copy's marks of the names its browsers keep.
 */
export interface Doors {
  readonly signIn: SignInService | null;
  readonly entry: EntryService;
  readonly names: NameMarks;
}

/**
 * The copy's sign-in as it stood when the request came; null when it had none.
 *
 * @security a request in flight while sign-in is set up or taken away - one answer for all its guards, so a request
 * let past one as signed in is never let past the next as nobody
 *
 * @throws Error when the route was added before the sign-in was kept: every route that asks for it comes after it.
 */
export function signInOf(c: Ctx): SignInService | null {
  const signIn = c.get('signIn');
  if (signIn === undefined) throw new Error(`${c.req.path} is not behind the sign-in kept at its start`);
  return signIn;
}

/** The doors the request may come through. */
export function doorsOf(c: Ctx, { entry, names }: Pick<Services, 'entry' | 'names'>): Doors {
  return { signIn: signInOf(c), entry, names };
}

/** The person a way names, and the session renewed on the way; null when it names nobody now. */
export async function personBy(
  c: Ctx,
  way: SignInWay,
  doors: Doors,
): Promise<{ readonly person: SignedIn; readonly renewed: Session | null } | null> {
  if (way.kind === 'name') {
    const isMarkedHere = isSameMark(way.mark, doors.names.mark(way.name));
    const person = isLocalCopy(c) && isMarkedHere ? await doors.entry.signedIn(way.name) : null;
    return person === null ? null : { person, renewed: null };
  }
  return doors.signIn === null ? null : doors.signIn.who(way.session);
}

/** The lines that keep a sign-in renewed on the way: its cookie, or the session kept before. */
export function renewedLines(by: KeptSignIn | null, renewed: Session): string[] {
  return by === null ? legacyLines(renewed) : [signInLine({ ...by, way: renewedWay(by.way, renewed) })];
}

/** The way with its session renewed, when it is an account's and one was. */
export function renewedWay(way: SignInWay, renewed: Session | null): SignInWay {
  return renewed !== null && way.kind === 'account' ? { ...way, session: renewed } : way;
}

/** The cookie's name a Set-Cookie line sets. */
function nameSet(line: string): string {
  return line.slice(0, line.indexOf('='));
}

/** The Set-Cookie lines, the last one for each cookie only, in the order of each one's last. */
export function lastPerName(lines: readonly string[]): string[] {
  return lines.filter((line, at) => !lines.slice(at + 1).some((later) => nameSet(later) === nameSet(line)));
}

/**
 * The Set-Cookie lines once this sign-in entered this workspace (none: entered nothing new) among the browser's
 * sign-ins: each one changed kept, each left with no workspace dropped, and the workspace open.
 */
export function enteringLines(held: readonly KeptSignIn[], signIn: KeptSignIn, workspace: Entered | null): string[] {
  const { kept, dropped } = enteredWith(held, signIn, workspace);
  const open = workspace === null ? [] : [openLine(workspace.id)];
  return [...kept.map((one) => signInLine(one)), ...dropped.map((slot) => droppedLine(slot)), ...open];
}

/** The Set-Cookie lines that leave the sign-in a request came through, when it is one the browser keeps: none else. */
export function leavingLines(by: KeptSignIn | null): string[] {
  return by === null ? [] : [droppedLine(by.slot), openLine(null)];
}

/**
 * The sign-in the request came through (null: the session kept before) and the session the guard renewed on the way
 * in, taken over by the route, so the guard sends no renewal of its own after it.
 */
export function takenOver(c: Ctx): { readonly by: KeptSignIn | null; readonly renewed: Session | null } {
  const renewed = c.get('renewed') ?? null;
  c.set('renewed', null);
  return { by: c.get('signedInBy') ?? null, renewed };
}
