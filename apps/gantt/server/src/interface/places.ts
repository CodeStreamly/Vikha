// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces' addresses over HTTP (#385): which workspace a request's host name is of, and the refusals there.
 *
 * @remarks
 * A copy whose settings give it every name under its own (`domain/copyHosts.ts`) serves each workspace at its address.
 * Everything the server answers there but the page's files and `/health` is of that workspace or refused: 404
 * `{"error", "reason": "no-workspace", "home"}` when no workspace has the address, `home` the copy's own address;
 * 403 `{"error", "reason": "not-a-member"}` for a person signed in who is not in it, who is told nothing more. The
 * page's files come at any address, so the page can say so.
 *
 * An address its workspace left (#387) leads to the workspace until another one takes it: a page asked for there is
 * sent to the same page at the address it has now (302, kept by no cache), and everything else is answered as at that
 * one, so a page open during the change and a tool that keeps the old link go on working.
 *
 * @security every request at a workspace's address - it is served from that workspace or not at all
 */
import type { Hono, MiddlewareHandler } from 'hono';
import type { CopyHosts } from '../domain/copyHosts.ts';
import { START } from '../domain/returnPage.ts';
import { hostOf, json, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { wideLeft } from './leftSignIns.ts';
import { hasLone } from './loneSession.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import { wideCookies } from './wideCookies.ts';

/** What is answered from a workspace, or for one: all but the page's files and the copy's health. */
const OF_WORKSPACE = /^\/(api|auth|mcp|\.well-known)(\/|$)/u;

/** The answer where a write came from the page of another address. */
const ELSEWHERE = 'This request came from another address';

/** The copy's origin with this host name in place of the request's. */
function originAt(c: Ctx, host: string): string {
  const url = new URL(siteOrigin(c));
  url.hostname = host;
  return url.origin;
}

/**
 * The address a workspace opens at; null when it is not offered: the request came by a name with no workspaces' names
 * under it (the machine's own, a copy without the setting), or with the lone session, which no other address gets,
 * unless it is known to name nobody.
 */
function workspaceUrl(c: Ctx, address: string): string | null {
  const place = c.get('place') ?? null;
  return place === null || hasLone(c) ? null : originAt(c, `${address}.${place.base}`);
}

/** The address as a field of an answer: none when it is not offered. */
export function urlField(c: Ctx, address: string | null): { readonly url?: string } {
  const url = address === null ? null : workspaceUrl(c, address);
  return url === null ? {} : { url };
}

/** The origin this workspace is reached at: its own address where one is offered, else the one the request came at. */
export function originOf(c: Ctx, address: string): string {
  return workspaceUrl(c, address) ?? siteOrigin(c);
}

/** The copy's own address, for a request that came at a workspace's; null for any other, which came at the copy's. */
function homeOf(c: Ctx): string | null {
  const place = c.get('place') ?? null;
  return place === null || c.get('at') === undefined ? null : originAt(c, place.base);
}

/** The copy's own origin, whichever of its addresses the request came at: agents of every workspace connect there. */
export function copyOrigin(c: Ctx): string {
  return homeOf(c) ?? siteOrigin(c);
}

/** The copy's own address as a field of an answer at a workspace's: none elsewhere. */
export function homeField(c: Ctx): { readonly home?: string } {
  const home = homeOf(c);
  return home === null ? {} : { home };
}

/** The start of the copy's own address, as the request's browser reaches it: from a workspace's address, in full. */
export function homeStart(c: Ctx): string {
  return `${homeOf(c) ?? ''}${START}`;
}

/** The refusal of a person signed in who is not in the workspace at the address. */
export function notMember(c: Ctx, more: Readonly<Record<string, unknown>> = {}): Response {
  return json(c, 403, { error: 'You are not in the workspace at this address', reason: 'not-a-member', ...more });
}

/** Whether these services are of another workspace than the one whose address the request came at. */
export function isOfAnother(c: Ctx, services: Services): boolean {
  const at = c.get('at');
  return at !== undefined && services.workspace.held()?.id !== at.id;
}

/** Whether a write at a workspace's address, or from the page of one, comes from another host name than it goes to. */
function isCrossing(c: Ctx, hosts: CopyHosts): boolean {
  const origin = c.req.header('Origin');
  if (c.req.method === 'GET' || origin === undefined) return false;
  const [from, to] = [hostOf(origin), hostOf(c.req.header('Host'))];
  return from !== to && [from, to].some((host) => (hosts.placeOf(host)?.address ?? null) !== null);
}

/** Every request learns where it came, and one across addresses is refused. */
function placed(hosts: CopyHosts): MiddlewareHandler<Bound> {
  return async (c, next) => {
    if (isCrossing(c, hosts)) return json(c, 403, { error: ELSEWHERE });
    c.set('place', hosts.placeOf(hostOf(c.req.header('Host'))));
    return next();
  };
}

/** Whether a browser asks for a page here, not for a part of one. */
function isPageAsked(c: Ctx): boolean {
  return c.req.method === 'GET' && c.req.header('Accept')?.includes('text/html') === true;
}

/** The same page at the address its workspace has now, when it was asked for at one it left; null when it was not. */
async function movedPage(
  c: Ctx,
  served: ServedWorkspaces,
  place: { readonly address: string; readonly base: string },
): Promise<Response | null> {
  const { address, base } = place;
  if (!isPageAsked(c)) return null;
  const at = await served.at(address);
  if (at === null || at.address === address) return null;
  const to = new URL(originAt(c, `${at.address}.${base}`));
  [to.pathname, to.search] = [c.req.path, new URL(c.req.url).search];
  c.header('Cache-Control', 'no-store');
  return c.redirect(to.href, 302);
}

/**
 * Keeps which workspace the request's address is of; at an address no workspace has, the answer saying so.
 *
 * @remarks
 * A request the copy's lock let by with no login is not told: it is answered as at an address some workspace has.
 */
async function noWorkspace(
  c: Ctx,
  served: ServedWorkspaces,
  place: { readonly address: string; readonly base: string },
): Promise<Response | null> {
  const at = await served.at(place.address);
  if (at !== null) c.set('at', at);
  if (at !== null || c.get('isPastLock') === true) return null;
  const home = originAt(c, place.base);
  return json(c, 404, { error: 'There is no workspace at this address', reason: 'no-workspace', home });
}

/** A request at a workspace's address learns which workspace it is, or is told there is none. */
function addressed(served: ServedWorkspaces): MiddlewareHandler<Bound> {
  return async (c, next) => {
    const place = c.get('place') ?? null;
    if (place === null || place.address === null) return next();
    const { address, base } = place;
    const answered = OF_WORKSPACE.test(c.req.path) ? noWorkspace : movedPage;
    return (await answered(c, served, { address, base })) ?? next();
  };
}

/** Every request after this knows the workspace whose address it came at, if any, and its browser's sign-ins. */
export function placeRoutes(app: Hono<Bound>, hosts: CopyHosts, served: ServedWorkspaces): void {
  app.use(placed(hosts));
  app.use(addressed(served));
  app.use(wideCookies());
  app.use(wideLeft(hosts, served.first().reporter));
}
