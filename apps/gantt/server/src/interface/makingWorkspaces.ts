// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who makes a workspace (`product/copy-administrators.md`): on a server the copy's owner alone, asked for at each request before
 * the routes that make one (`switcher.ts`), or, while the copy holds no workspace at all and its environment names no
 * owner, whoever signed in, who then makes its first and owns the copy (#386), or, where its sign-up is open, whoever signed in (#394); on the copy's own
 * machine whoever they let.
 *
 * @security making a workspace - on a server only the copy's owner, whichever workspace they are in, unless its sign-up
 * is open; for a copy with none its first alone, so of two who ask at once the later gets 403, as all others do
 */
import type { Hono } from 'hono';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import { isUnowned } from './accountInNone.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { isOwnerOfCopy } from './copyOwner.ts';
import type { ServedWorkspaces } from './services.ts';

/**
 * Whether the request makes a workspace, or asks whether one may have an address: never the list of those there are.
 *
 * @remarks
 * It is asked of the path as the router matches it (`c.req.path`, decoded), so an escaped letter passes nothing by.
 */
function isMaking(c: Ctx): boolean {
  const { method, path } = c.req;
  return path === '/api/workspaces/address' || (path === '/api/workspaces' && method === 'POST');
}

/** The answer to whoever may make no workspace. */
export function notMade(c: Ctx): Response {
  return json(c, 403, { error: copyOwnersOnly('makes a workspace') });
}

/**
 * The guard of the two routes that make a workspace, added before them: whoever may make none on a server is refused
 * before the body is read, so nothing is made.
 */
export function makingGuard(app: Hono<Bound>, served: ServedWorkspaces): void {
  app.use(async (c, next) => {
    if (!isMaking(c)) return next();
    const email = c.get('signedIn')?.email ?? null;
    if (await isOwnerOfCopy(c, served.first(), { email, isAllowedHere: true })) return next();
    if (await isUnowned(served)) c.set('makesFirst', true);
    else if (!served.first().isSignUpOpen) return notMade(c);
    return next();
  });
}
