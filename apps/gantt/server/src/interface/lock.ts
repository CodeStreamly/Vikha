// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One login and password before a whole copy, asked by the browser itself (HTTP Basic).
 *
 * @remarks
 * It stands before the copy's own sign-in and takes nothing from it: whoever is let through still signs in.
 *
 * A browser keeps the two for one host name alone (RFC 7617 §2.2). Where the copy's workspaces have names of their own,
 * whoever was let in at one is given a cookie for them all, so they are asked once; it opens nothing once the login or
 * the password is another.
 *
 * A browser sends the two with a page it opens, yet leaves them out of some of what that page asks for, its fonts among
 * them. Told to ask there too, it would show its window again over a page already open, so it is told only at a page.
 *
 * @security whoever reaches a copy on the internet - nothing of it is answered without the login, or the cookie given
 *   for it, but that it is up, with no version, and what an AI client asks by itself: it brings a token of its own, which
 *   a person gives it behind the lock
 */
import { createHash } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { auth } from 'hono/utils/basic-auth';
import { KEPT } from '../common/kept.ts';
import { isSameMark } from '../common/sameMark.ts';
import type { CopyHosts, Place } from '../domain/copyHosts.ts';
import { hostOf, json, pathOf, type Bound, type Ctx } from './answering.ts';
import { cookie, cookieOf } from './cookies.ts';
import type { Lock } from './services.ts';
import { reachOf } from './wideCookies.ts';

/** What an AI client asks by itself, with no login; a link it is given to a file brings its own secret (`fileLinks.ts`). */
const OPEN = /^\/(mcp|mcp\/copy|mcp\/register|mcp\/token|\.well-known\/.*)$/u;

/** What the browser is told to ask for. */
const ASKING = 'Basic realm="Vikha", charset="UTF-8"';

/** The two as one mark of one length, whatever they are. */
function markOf(login: string, password: string): string {
  return createHash('sha256')
    .update(JSON.stringify([login, password]))
    .digest('hex');
}

/** The cookie of a browser that was let in. */
const LET_IN = 'vikha_lock';

/** Whether the request brings the login and the password this mark is of. */
function isGiven(c: Ctx, own: string): boolean {
  const given = auth(c.req.raw);
  return given !== undefined && isSameMark(markOf(given.username, given.password), own);
}

/** Whether the browser keeps this mark, left with it when it was let in. */
function isLetIn(c: Ctx, left: string): boolean {
  const kept = cookieOf(c, LET_IN);
  return kept !== undefined && isSameMark(kept, left);
}

/** The Set-Cookie line that lets a browser in by this mark at the copy's name and every name under it. */
function letInLine(mark: string, { base }: Place): string {
  return cookie(LET_IN, mark, { path: '/', seconds: KEPT }) + reachOf(base);
}

/** Whether a page is being opened: a browser says what each request is for, and whoever does not say is taken for one. */
function isPageOpened(c: Ctx): boolean {
  return (c.req.header('Sec-Fetch-Dest') ?? 'document') === 'document';
}

/** What anybody is told without the login: that the copy is up, or that it asks for one. */
function closed(c: Ctx): Response {
  if (pathOf(c) === '/health') return json(c, 200, { status: 'ok' });
  const refused = json(c, 401, { error: 'This Vikha asks for a login and a password' });
  if (isPageOpened(c)) refused.headers.set('WWW-Authenticate', ASKING);
  return refused;
}

/** Lets a request through by the login and the password, or by what they left; every one where the copy has no lock. */
export function behindLock(lock: Lock | null, hosts: Pick<CopyHosts, 'placeOf'>): MiddlewareHandler<Bound> {
  if (lock === null) return (_c, next) => next();
  const own = markOf(lock.login, lock.password);
  const left = markOf(LET_IN, own);
  return async (c, next) => {
    if (isLetIn(c, left)) return next();
    if (!isGiven(c, own)) {
      if (!OPEN.test(pathOf(c))) return closed(c);
      c.set('isPastLock', true);
      return next();
    }
    await next();
    const place = hosts.placeOf(hostOf(c.req.header('Host')));
    if (place !== null) c.res.headers.append('Set-Cookie', letInLine(left, place));
    return undefined;
  };
}
