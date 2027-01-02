// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-ins a browser keeps (#245), one cookie each, `vikha_in_<slot>_<the second it was made at>`.
 *
 * @remarks
 * Each holds its way (a name typed on a local copy, or an account's session) and the workspaces entered with it;
 * `vikha_workspace` names the workspace open. A request is served through the sign-in that entered the open
 * workspace, else, with none open, through the last one that entered none, whose person has yet to choose (#388), else
 * through the lone session (`loneSession.ts`), else through the first it keeps; past a lone session that names nobody,
 * only where it asks who is there. A name holds only with the copy's mark of it, so a copy installed anew does not take another's (#371).
 *
 * One slot per name and per account (a hash of it), so signing in with an account again replaces its session and two
 * cookies never hold one refresh token, which the sign-in server would take as stolen once one of them renews it. The
 * second in the name (none in one from before it was told) says which sign-in is the oldest, and keeps two of one
 * account apart: an answer that drops the one before never drops one made meanwhile, and of the two the last counts.
 * Only a bounded set is read (`signInBound.ts`); the rest leaves the browser with the answer (`leftSignIns.ts`). A
 * cookie's value is base64url JSON, checked as it is read (`signInCookies.ts`); one that is not is no sign-in. What a cookie says is only what the
 * browser was told: the person comes from the session's tokens checked with the sign-in server, or from a name typed
 * on a local copy, and every workspace is checked against them on the server (`requestWorkspace.ts`, `switcher.ts`).
 *
 * @security every request - the person comes from a checked session or a local copy's name, never from a cookie's word
 */
import { createHash } from 'node:crypto';
import type { EntryService } from '../application/entry.ts';
import type { SignInService } from '../application/signIn.ts';
import type { Known, NameMarks, Renewing, Session, Standing } from '../application/signInPorts.ts';
import { KEPT } from '../common/kept.ts';
import { isSameMark } from '../common/sameMark.ts';
import { enteredWith, type KeptSignIn, type Reentered, type SignInWay } from '../application/switcher.ts';
import type { Entered } from '../application/workspacePorts.ts';
import { keptBy, type Ctx } from './answering.ts';
import { cookie, cookieOf, sentCookies } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import { endsAtLone, hasLone } from './loneSession.ts';
import { passOn } from './passedOn.ts';
import type { Services } from './services.ts';
import { byNewest, pastBound } from './signInBound.ts';
import { droppedLine, nameOf, roomOf, signInLine, signInsIn } from './signInCookies.ts';

/** The cookie that names the workspace a browser has open. */
export const OPEN = 'vikha_workspace';

/** The slot of a name, or of an account by its id at the sign-in server. */
export function slotFor(kind: SignInWay['kind'], key: string): string {
  const hash = createHash('sha256').update(`${kind}:${key}`).digest('hex');
  return `${kind.charAt(0)}${hash.slice(0, 20)}`;
}

/** The second the request came at. */
export function nowOf(c: Ctx): number {
  return keptBy(c, 'now', 'the sign-in kept at its start');
}

/** The last sign-in of each name and account among these, by slot. */
export function lastOfEach(c: Ctx, signIns: readonly KeptSignIn[]): KeptSignIn[] {
  const newest = byNewest(signIns, nowOf(c));
  const last = newest.filter((one, at) => newest.findIndex(({ slot }) => slot === one.slot) === at);
  return last.sort((one, other) => one.slot.localeCompare(other.slot));
}

/** The sign-ins the browser keeps, by slot: within the bound, the one the request goes through always among them. */
export function keptSignIns(c: Ctx): KeptSignIn[] {
  const last = lastOfEach(c, signInsIn(sentCookies(c)));
  const by = chosenSignIn(c, last)?.by ?? null;
  const over = pastBound(last, { now: nowOf(c), roomOf, isInUse: (one) => by !== null && nameOf(one) === nameOf(by) });
  return last.filter((one) => !over.includes(one));
}

/** The Set-Cookie line that opens this workspace (none: forgets which was open). */
export function openLine(id: string | null): string {
  return cookie(OPEN, id ?? '', { path: '/', seconds: id === null ? 0 : KEPT });
}

/** The sign-in a request goes through (null: the lone session), and the workspace it asks for. */
export interface Chosen {
  readonly by: KeptSignIn | null;
  readonly asked: string | null;
}

/** The workspace open where the request came: the one whose address it is, else the one the browser keeps as open. */
function openIn(c: Ctx): string | null {
  return c.get('at')?.id ?? cookieOf(c, OPEN) ?? null;
}

/**
 * The sign-in the request goes through, and the workspace it asks for; null when the browser keeps none.
 *
 * @remarks
 * At a workspace's address it asks for that workspace, whichever is open elsewhere, through the sign-in found for it
 * (`addressedPerson.ts`).
 */
export function chosenSignIn(c: Ctx, kept: readonly KeptSignIn[]): Chosen | null {
  return c.get('chosen') ?? chosenAmong(c, kept);
}

/** The last sign-in made of these whose person has yet to choose a workspace: none is open, and it entered none. */
function choosingAmong(c: Ctx, kept: readonly KeptSignIn[]): KeptSignIn | undefined {
  if (openIn(c) !== null) return undefined;
  return byNewest(kept, nowOf(c)).find(({ entered }) => entered.length === 0);
}

/** The first of these sign-ins, and what is open or else it entered first; null when there is none. */
function firstOf(kept: readonly KeptSignIn[], open: string | null): Chosen | null {
  const asking = kept.flatMap((by) =>
    (open === null ? by.entered.map(({ id }) => id) : [open]).map((asked) => ({ by, asked })),
  );
  return asking[0] ?? null;
}

/**
 * The sign-in of these that entered the open workspace, else the one whose person has yet to choose, else the lone
 * session, else the first, which a request past a dead lone session is served through only where it asks who is there.
 */
function chosenAmong(c: Ctx, kept: readonly KeptSignIn[]): Chosen | null {
  const open = openIn(c);
  const by = kept.find((signIn) => signIn.entered.some((entered) => entered.id === open)) ?? choosingAmong(c, kept);
  if (by !== undefined) return { by, asked: open };
  if (hasLone(c)) return { by: null, asked: open };
  return endsAtLone(c) ? null : firstOf(kept, open);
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

/** Keeps this sign-in's session with the answer the moment it is renewed. */
export function keeping(c: Ctx, by: KeptSignIn): Renewing {
  return (renewed) => {
    passOn(c, [signInLine({ ...by, way: renewedWay(by.way, renewed) }, openIn(c) ?? undefined)]);
  };
}

/**
 * What asking about each sign-in the browser keeps gives.
 *
 * @remarks
 * A failure is thrown once every one was answered, so a session renewed after it is kept too.
 */
export async function askedOfEach<T>(c: Ctx, ask: (signIn: KeptSignIn) => Promise<T>): Promise<T[]> {
  const asked = keptSignIns(c).map(ask);
  await Promise.allSettled(asked);
  return Promise.all(asked);
}

/** The id of the workspace whose address was asked; null at an address of none. */
function askedIn(c: Ctx): string | null {
  return c.get('at')?.id ?? null;
}

/**
 * Whom a sign-in names now, in a workspace of the copy or in none, and the session renewed on the way; null for nobody.
 *
 * @remarks
 * At a workspace's address that workspace is looked at first, and the rest of the copy's only for one who is not in it.
 *
 * @security a name typed on the copy's own machine - only one this copy marked and still keeps, and only there
 */
export async function standingBy(c: Ctx, by: KeptSignIn, doors: Doors): Promise<Standing | null> {
  const [{ way }, at] = [by, askedIn(c)];
  if (way.kind === 'account') return doors.signIn?.standing(way.session, keeping(c, by), at) ?? null;
  const isMarkedHere = isSameMark(way.mark, doors.names.mark(way.name));
  const standing = isLocalCopy(c) && isMarkedHere ? await doors.entry.standing(way.name, at) : null;
  return standing === null ? null : { ...standing, renewed: null };
}

/**
 * The person a sign-in names, and the session renewed on the way; null when it names nobody in a workspace now.
 *
 * @remarks
 * Whoever is in no workspace is nobody here, but a session renewed to learn that is kept.
 */
export async function personBy(c: Ctx, by: KeptSignIn, doors: Doors): Promise<Known | null> {
  const standing = await standingBy(c, by, doors);
  return standing?.isIn === true ? { person: standing.person, renewed: standing.renewed } : null;
}

/** The way with its session renewed, when it is an account's and one was. */
export function renewedWay(way: SignInWay, renewed: Session | null): SignInWay {
  return renewed !== null && way.kind === 'account' ? { ...way, session: renewed } : way;
}

/** Those of these sign-ins that keep no workspace once one was entered. */
export function leftIn(held: readonly KeptSignIn[], { dropped }: Reentered): KeptSignIn[] {
  return held.filter(({ slot }) => dropped.includes(slot));
}

/**
 * The Set-Cookie lines once a workspace was entered (none: nothing new was) in a browser of these sign-ins: each one
 * changed kept, each left with no workspace dropped, and the workspace open.
 */
export function reenteredLines(held: readonly KeptSignIn[], after: Reentered, workspace: Entered | null): string[] {
  const open = workspace === null ? [] : [openLine(workspace.id)];
  const dropped = leftIn(held, after).map((one) => droppedLine(one));
  return [...after.kept.map((one) => signInLine(one, workspace?.id)), ...dropped, ...open];
}

/** The same lines once this sign-in of the browser's entered this workspace (none: entered nothing new). */
export function enteringLines(held: readonly KeptSignIn[], signIn: KeptSignIn, workspace: Entered | null): string[] {
  return reenteredLines(held, enteredWith(held, signIn, workspace), workspace);
}

/** The Set-Cookie lines that leave the sign-in a request came through, when it is one the browser keeps: none else. */
export function leavingLines(by: KeptSignIn | null): string[] {
  return by === null ? [] : [droppedLine(by), openLine(null)];
}

/**
 * The sign-in the request came through (null: the lone session) and the session the guard renewed on the way
 * in.
 */
export function takenOver(c: Ctx): { readonly by: KeptSignIn | null; readonly renewed: Session | null } {
  return { by: c.get('signedInBy') ?? null, renewed: c.get('renewed') ?? null };
}
