// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who makes a workspace (`product/copy-administrators.md`): on a server the copy's owner alone, asked for at each request before
 * the routes that make one (`switcher.ts`); on the copy's own machine whoever they let.
 *
 * @security making a workspace - on a server only the copy's owner, whichever workspace they are in; others get 403
 */
import type { Hono, MiddlewareHandler } from 'hono';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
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

/** The refusal of whoever is not the copy's owner on a server: before the body is read, so nothing is made. */
function makersOnly(served: ServedWorkspaces): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (!isMaking(c)) return next();
    const asking = { email: c.get('signedIn')?.email ?? null, isAllowedHere: true };
    if (await isOwnerOfCopy(c, served.first(), asking)) return next();
    return json(c, 403, { error: copyOwnersOnly('makes a workspace') });
  };
}

/** The guard of the two routes that make a workspace, added before them. */
export function makingGuard(app: Hono<Bound>, served: ServedWorkspaces): void {
  app.use(makersOnly(served));
}
