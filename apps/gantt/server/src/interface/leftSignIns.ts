// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-ins that leave a browser: one signed in again, one left with no workspace when another enters, those past
 * the bound (`signInBound.ts`), and those kept for every name where the copy gives none, each account's session ended
 * at the server too.
 *
 * @security every session replaced or dropped - it opens nothing once the browser keeps it no more
 */
import type { MiddlewareHandler } from 'hono';
import type { ErrorReporter } from '../application/ports.ts';
import { enteredWith, movedOut, type KeptSignIn } from '../application/switcher.ts';
import type { Entered } from '../application/workspacePorts.ts';
import type { CopyHosts } from '../domain/copyHosts.ts';
import { hostOf, requestFields, type Bound, type Ctx } from './answering.ts';
import { cookieIn, cookieOf, cookiesAfter, sentCookies } from './cookies.ts';
import { MOST, pastBound } from './signInBound.ts';
import { droppedLine, nameOf, PREFIX, roomOf, signInLine, signInsIn } from './signInCookies.ts';
import {
  chosenSignIn,
  keptSignIns,
  lastOfEach,
  leftIn,
  nowOf,
  OPEN,
  openLine,
  reenteredLines,
  signInOf,
} from './signIns.ts';
import { droppedWideLine, wideSignInsIn } from './wideCookies.ts';

/** A sign-in just made, and the workspace it entered; null when it entered none. */
interface Entering {
  readonly signIn: KeptSignIn;
  readonly workspace: Entered | null;
}

/** A workspace a person joined by an invitation, and the browser's sign-in that proves the address it was for. */
interface Joined {
  /** The sign-in, its session as renewed; null: the session kept before the browser kept several. */
  readonly by: KeptSignIn | null;
  readonly workspace: Entered;
}

/**
 * End at the server the sessions of these sign-ins, which the browser keeps no more.
 *
 * @remarks
 * One that cannot be ended is reported and stops nothing: the answer goes out with the browser's cookies as they
 * should be. A name has no session, and a copy without sign-in has ended its own already.
 */
async function endSessions(c: Ctx, reporter: ErrorReporter, left: readonly KeptSignIn[]): Promise<void> {
  const signIn = signInOf(c);
  if (signIn === null) return;
  const sessions = left.flatMap(({ way }) => (way.kind === 'account' ? [way.session] : []));
  const ending = sessions.map((session) =>
    signIn.endLeft(session).catch((error: unknown) => {
      reporter.report(error, requestFields(c));
    }),
  );
  await Promise.all(ending);
}

/** Every sign-in the request's cookies hold, the ones past the bound and those another took the place of included. */
function sentSignIns(c: Ctx): KeptSignIn[] {
  return signInsIn(sentCookies(c));
}

/**
 * The lines that drop the cookies this sign-in takes the place of, their sessions ended with those of the ones `left`.
 */
async function replacing(
  c: Ctx,
  reporter: ErrorReporter,
  { signIn, left }: { readonly signIn: KeptSignIn; readonly left: readonly KeptSignIn[] },
): Promise<string[]> {
  const before = sentSignIns(c).filter(({ slot }) => slot === signIn.slot);
  await endSessions(c, reporter, [...before, ...left]);
  return before.filter((one) => nameOf(one) !== nameOf(signIn)).map((one) => droppedLine(one));
}

/**
 * The Set-Cookie lines that open a workspace under the sign-in its person joined it with, by the invitation's link or
 * from the list: moved out of any other of the browser's, and the session of one left with none ended.
 *
 * @remarks
 * `checked` are the browser's sign-ins as they were found while the request was answered: a session renewed on the way
 * is kept or ended as it now is, since the one the request brought opens nothing any more. The session kept before the
 * browser kept several has no list of workspaces entered: once no sign-in holds the workspace open, it is served under
 * that session (`signIns.ts`).
 */
export async function joining(
  c: Ctx,
  { checked, reporter }: { readonly checked: readonly KeptSignIn[]; readonly reporter: ErrorReporter },
  { by, workspace }: Joined,
): Promise<readonly string[]> {
  const held = keptSignIns(c).map((kept) => checked.find(({ slot }) => slot === kept.slot) ?? kept);
  const after = by === null ? movedOut(held, workspace) : enteredWith(held, by, workspace);
  await endSessions(c, reporter, leftIn(held, after));
  return reenteredLines(held, after, workspace);
}

/** The Set-Cookie lines that keep this sign-in among the browser's own, the sessions it takes the place of ended. */
export async function entering(
  c: Ctx,
  reporter: ErrorReporter,
  { signIn, workspace }: Entering,
): Promise<readonly string[]> {
  const held = lastOfEach(c, sentSignIns(c));
  const after = enteredWith(held, signIn, workspace);
  const replaced = await replacing(c, reporter, { signIn, left: leftIn(held, after) });
  return [...replaced, ...reenteredLines(held, after, workspace)];
}

/**
 * The Set-Cookie lines that keep this sign-in, just made and with nothing entered, and leave no workspace open, for its
 * person to choose one (#388).
 *
 * @remarks
 * What the browser entered with the same name or account before is forgotten with the sign-in this one replaces: that
 * is how the next request tells a person who has yet to choose (`signIns.ts`).
 */
export async function choosing(c: Ctx, reporter: ErrorReporter, signIn: KeptSignIn): Promise<readonly string[]> {
  const replaced = await replacing(c, reporter, { signIn, left: [] });
  const closed = cookieOf(c, OPEN) === undefined ? [] : [openLine(null)];
  return [...replaced, signInLine(signIn), ...closed];
}

/**
 * The sign-ins that leave the browser once this answer reaches it: each one a later one took the place of, then those
 * past the bound, the oldest first.
 *
 * @remarks
 * In use, so never past the bound, are the sign-in the request came through and the one that entered the workspace the
 * answer leaves open, which one just made does. No more leave with one answer than a browser may keep, so the calls
 * that end them stay bounded; the rest leaves with the next.
 */
function leaving(c: Ctx): KeptSignIn[] {
  const [sent, after] = [sentSignIns(c), cookiesAfter(c)];
  const lastSent = lastOfEach(c, sent);
  const names = new Set(sent.map((one) => nameOf(one)));
  const current = new Set(lastSent.map((one) => nameOf(one)));
  const jar = signInsIn(after);
  const last = lastOfEach(
    c,
    jar.filter((one) => current.has(nameOf(one)) || !names.has(nameOf(one))),
  );
  const by = chosenSignIn(c, lastSent)?.by ?? null;
  const open = cookieIn(after, OPEN);
  const isInUse = (one: KeptSignIn): boolean =>
    (by !== null && nameOf(by) === nameOf(one)) || one.entered.some((entered) => entered.id === open);
  const past = pastBound(last, { now: nowOf(c), roomOf, isInUse });
  return [...jar.filter((one) => !last.includes(one)), ...past].slice(0, MOST);
}

/** Every answer brings the browser's sign-ins within the bound: those past it dropped, their sessions ended. */
export function keptWithinBound(reporter: ErrorReporter): MiddlewareHandler<Bound> {
  return async (c, next) => {
    await next();
    const left = leaving(c);
    for (const one of left) c.res.headers.append('Set-Cookie', droppedLine(one));
    await endSessions(c, reporter, left);
  };
}

/** How many of the host's own sign-ins this answer drops. */
function droppedWith(c: Ctx): number {
  return c.res.headers.getSetCookie().filter((line) => line.startsWith(PREFIX) && line.includes('=;')).length;
}

/**
 * At a name of the copy's own that gives no names under it, every answer drops the sign-ins the browser keeps for all
 * of them, their sessions ended.
 *
 * @remarks
 * Each is dropped for every listed name this one is or lies under, since the browser does not tell which of them it was
 * kept for. With the host's own that leave, no more go with one answer than a browser may keep; the rest goes with the
 * next, and a cookie's name is dropped once no sign-in under it is left to end.
 */
export function wideLeft(hosts: CopyHosts, reporter: ErrorReporter): MiddlewareHandler<Bound> {
  return async (c, next) => {
    await next();
    const host = hostOf(c.req.header('Host'));
    if (!hosts.givesNone(host)) return;
    const kept = wideSignInsIn(sentCookies(c));
    const room = Math.max(MOST - droppedWith(c), 0);
    const [left, waiting] = [kept.slice(0, room), new Set(kept.slice(room).map((one) => nameOf(one)))];
    const gone = left.filter((one) => !waiting.has(nameOf(one)));
    const lines = gone.flatMap((one) => hosts.namesOver(host).map((name) => droppedWideLine(one, name)));
    for (const line of new Set(lines)) c.res.headers.append('Set-Cookie', line);
    await endSessions(c, reporter, left);
  };
}
