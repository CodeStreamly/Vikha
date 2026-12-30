// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One login and password before a whole copy, asked by the browser itself (HTTP Basic).
 *
 * @remarks
 * It stands before the copy's own sign-in and takes nothing from it: whoever is let through still signs in.
 *
 * A browser sends the two with a page it opens, yet leaves them out of some of what that page asks for, its fonts among
 * them. Told to ask there too, it would show its window again over a page already open, so it is told only at a page.
 *
 * @security whoever reaches a copy on the internet - nothing of it is answered without the login but that it is up, with
 *   no version, and what an AI client asks by itself: it brings a token of its own, which a person gives it behind the lock
 */
import { createHash } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { auth } from 'hono/utils/basic-auth';
import { isSameMark } from '../common/sameMark.ts';
import { json, pathOf, type Bound, type Ctx } from './answering.ts';
import type { Lock } from './services.ts';

/** What an AI client asks by itself, with no login. */
const OPEN = /^\/(mcp|mcp\/register|mcp\/token|\.well-known\/.*)$/u;

/** What the browser is told to ask for. */
const ASKING = 'Basic realm="Vikha", charset="UTF-8"';

/** The two as one mark of one length, whatever they are. */
function markOf(login: string, password: string): string {
  return createHash('sha256')
    .update(JSON.stringify([login, password]))
    .digest('hex');
}

/** Whether a page is being opened: a browser says what each request is for, and whoever does not say is taken for one. */
function isPageOpened(c: Ctx): boolean {
  return (c.req.header('Sec-Fetch-Dest') ?? 'document') === 'document';
}

/** Lets a request through by the login and the password alone; every one where the copy has no lock. */
export function behindLock(lock: Lock | null): MiddlewareHandler<Bound> {
  if (lock === null) return (_c, next) => next();
  const own = markOf(lock.login, lock.password);
  return async (c, next) => {
    const given = auth(c.req.raw);
    const isLet = given !== undefined && isSameMark(markOf(given.username, given.password), own);
    if (!isLet && OPEN.test(pathOf(c))) c.set('isPastLock', true);
    if (isLet || c.get('isPastLock') === true) return next();
    if (pathOf(c) === '/health') return json(c, 200, { status: 'ok' });
    const refused = json(c, 401, { error: 'This Vikha asks for a login and a password' });
    if (isPageOpened(c)) refused.headers.set('WWW-Authenticate', ASKING);
    return refused;
  };
}
