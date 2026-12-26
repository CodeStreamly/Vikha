// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The browser's sign-ins at every address of a copy whose workspaces have host names (#385): one cookie each for the
 * copy's own name and all under it, `vikha_on_<slot>_<second>`, in place of the host's own `vikha_in_...`.
 *
 * @remarks
 * The rest of the server reads and writes a sign-in under one name (`signInCookies.ts`), and here the name, and whom
 * the browser sends it to, are changed on the way in and out. One cookie, not a copy per address: two that hold one
 * refresh token end the session once either renews it. The name differs from the host's own, since a browser may
 * keep both under one name and send them in either order.
 *
 * A sign-in kept before the copy's workspaces had host names is still read at the copy's own address, and moved with
 * the switcher's list or a switch, which check every sign-in now, so no value moved is staler than the one checked.
 * At a name of the copy's own that gives no names under it, a sign-in of every address is not read, and leaves the
 * browser (`leftSignIns.ts`).
 *
 * Which workspace is open stays with the copy's own address alone: at a workspace's address it is the address that
 * says so, and nothing there changes what the copy's own shows.
 *
 * @security the browser's sign-ins - they reach only names under the copy's own, all of them the copy's by its
 * settings; a workspace's address reads none that was written for one host, and a name that gives none under it reads
 * none that was written for every name
 */
import type { MiddlewareHandler } from 'hono';
import type { KeptSignIn } from '../application/switcher.ts';
import type { Place } from '../domain/copyHosts.ts';
import type { Bound, Ctx } from './answering.ts';
import { cookie, cookieIn, cookiesAfter, sentCookies } from './cookies.ts';
import { LONE } from './loneSession.ts';
import { lastPerName } from './passedOn.ts';
import { droppedLine, LONGEST, nameOf, PREFIX, signInLine, signInsIn } from './signInCookies.ts';
import { OPEN } from './signIns.ts';

/** The start of the name of a sign-in's cookie sent to every address. */
const WIDE = 'vikha_on_';

/** The cookies that are only the copy's own address's: the workspace open there, and the lone session. */
const HOME_ONLY: readonly string[] = [OPEN, ...LONE];

/** A cookie's name: what comes before its value in a header's pair or a Set-Cookie line. */
function nameIn(pair: string): string {
  return pair.slice(0, Math.max(pair.indexOf('='), 0));
}

/** The cookies of this Cookie header, one `name=value` each. */
function pairsIn(sent: string): string[] {
  return sent.split(';').map((pair) => pair.trim());
}

/** Those of these cookies that are a sign-in of every address, under the name the server reads it by. */
function wideIn(pairs: readonly string[]): string[] {
  return pairs.filter((pair) => pair.startsWith(WIDE)).map((pair) => PREFIX + pair.slice(WIDE.length));
}

/**
 * The sign-ins of every address in this Cookie header, those under one name together; a cookie that is not one is no
 * sign-in.
 *
 * @remarks
 * A browser sends two cookies under one name where two names of the copy's, one under the other, each kept its own.
 */
export function wideSignInsIn(sent: string): KeptSignIn[] {
  const all = wideIn(pairsIn(sent)).flatMap((pair) => signInsIn(pair));
  return [...Map.groupBy(all, nameOf).values()].flat();
}

/** What makes a Set-Cookie line's cookie go to this name and all under it. */
export function reachOf(base: string): string {
  return `; Domain=${base}`;
}

/** A sign-in's Set-Cookie line, under its name of every address and sent to this name and all under it. */
function widenedLine(line: string, base: string): string {
  return WIDE + line.slice(PREFIX.length) + reachOf(base);
}

/** The Set-Cookie line that drops this sign-in of every address from this name and all under it. */
export function droppedWideLine(signIn: KeptSignIn, base: string): string {
  return widenedLine(droppedLine(signIn), base);
}

/** The Cookie header as the server reads it: the sign-ins of every address, then what this address may read beside. */
function readHere(sent: string, { address }: Place): string {
  const pairs = pairsIn(sent);
  const isRead = (pair: string): boolean => !pair.startsWith(PREFIX) && !HOME_ONLY.includes(nameIn(pair));
  return [...wideIn(pairs), ...(address === null ? pairs : pairs.filter(isRead))].join('; ');
}

/** The line that keeps this sign-in's cookie at every address, the workspace open here the last it forgets. */
function widened(c: Ctx, line: string, { base }: Place): string {
  const [signIn] = signInsIn(line);
  const open = c.get('at')?.id ?? cookieIn(cookiesAfter(c), OPEN);
  const fitted = signIn === undefined ? line : signInLine(signIn, open, LONGEST - reachOf(base).length);
  return widenedLine(fitted, base);
}

/** Whether the answer comes once every sign-in was checked now: the switcher's list, a switch. */
function isEachChecked(c: Ctx): boolean {
  return ['GET /api/workspaces', 'PUT /api/session'].includes(`${c.req.method} ${c.req.path}`);
}

/** The lines that move to every address the sign-ins one host keeps, where each was checked and none was written. */
function movedLines(c: Ctx, sent: string, written: readonly string[]): string[] {
  if (!isEachChecked(c)) return [];
  const known = new Set([...wideIn(pairsIn(sent)), ...written].map(nameIn));
  return signInsIn(sent)
    .filter((one) => !known.has(nameOf(one)))
    .map((one) => signInLine(one));
}

/** The answer's cookies, each sign-in's kept at every address and dropped where one host kept it. */
function writtenHere(c: Ctx, sent: string, place: Place): string[] {
  const written = lastPerName(c.res.headers.getSetCookie());
  const lines = [...movedLines(c, sent, written), ...written];
  const signIns = lines.filter((line) => line.startsWith(PREFIX));
  const others = lines.filter((line) => !line.startsWith(PREFIX));
  const isHome = place.address === null;
  const names = new Set(signIns.map(nameIn));
  const left = isHome
    ? pairsIn(sent)
        .map(nameIn)
        .filter((name) => names.has(name))
    : [];
  return [
    ...signIns.map((line) => widened(c, line, place)),
    ...left.map((name) => cookie(name, '', { path: '/', seconds: 0 })),
    ...(isHome ? others : others.filter((line) => !HOME_ONLY.includes(nameIn(line)))),
  ];
}

/** Where the copy's workspaces have host names, the browser's sign-ins are kept for all of them. */
export function wideCookies(): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const place = c.get('place') ?? null;
    if (place === null) return next();
    const sent = sentCookies(c);
    c.set('cookies', readHere(sent, place));
    await next();
    const lines = writtenHere(c, sent, place);
    c.res.headers.delete('Set-Cookie');
    for (const line of lines) c.res.headers.append('Set-Cookie', line);
    return undefined;
  };
}
