// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own address where its workspaces have theirs (`vikha.local` over `acme.vikha.local`): it opens none
 * itself, and leads to the one a person is to work in.
 *
 * @remarks
 * Which workspace the browser opened last is still told there, since the API and the agents' `/mcp` answer at it as
 * before; only a person's page goes by what is here. A page is led only to an address under the one it is at, so one
 * already led there is never led on; the one page led across, from another workspace's address too, is one whose link
 * names its workspace, and it stops at that workspace's.
 *
 * Two pages do open the workspace opened last at the copy's own address, for they know no other. When the workspaces
 * cannot be read the failure is reported, and the page loaded again is led as ever. An old lone session, from before a
 * browser kept several, is known at no other address, so the server gives its workspaces none: led there, the person
 * would be signed out.
 *
 * @security the page asked for, which anybody may write in a link - the host led to is only ever that of a workspace
 * the server listed for this browser's sign-ins; the link gives the page there and nothing of the host
 */
import type { PageAddress } from './signInPage.ts';

/** A workspace as far as its address: null when it has none to go to; and whether it is the one open. */
interface Placed {
  readonly url: string | null;
  readonly current: boolean;
}

/** Where the page is: its host name, and the page there. */
export interface PageAt extends PageAddress {
  readonly hostname: string;
}

/** The page the person is at, at another origin. */
export function samePageAt(origin: string, { pathname, search, hash }: PageAddress): string {
  return Object.assign(new URL(origin), { pathname, search, hash }).href;
}

/** The page the person is at, at the address a workspace opens at; the copy's start as it is, where it has none. */
export function pageThere(url: string, at: PageAddress): string {
  return URL.canParse(url) ? samePageAt(url, at) : url;
}

/** The workspace's address when the page is at the copy's own, above it; else null. */
function under({ url }: Pick<Placed, 'url'>, { hostname }: PageAt): string | null {
  return url !== null && new URL(url).hostname.endsWith(`.${hostname}`) ? url : null;
}

/** The same page at the workspace's own address, for a page at the copy's; null when the page stays where it is. */
export function ledTo(workspace: Pick<Placed, 'url'> | undefined, at: PageAt): string | null {
  const url = workspace === undefined ? null : under(workspace, at);
  return url === null ? null : samePageAt(url, at);
}

/** The same page at the address of the workspace its link names, from any other; null when it is there, or has none. */
export function ledAcross({ url }: Pick<Placed, 'url'>, at: PageAt): string | null {
  return url === null || new URL(url).hostname === at.hostname ? null : samePageAt(url, at);
}

/** The only workspace there is, for a page at the copy's own address; undefined for any other page, or with several. */
export function onlyHere<Row extends Placed>(rows: readonly Row[] | null, at: PageAt): Row | undefined {
  const [only, ...others] = rows ?? [];
  return others.length === 0 && ledTo(only, at) !== null ? only : undefined;
}

/** The workspaces as they are open at this address: at the copy's own, above theirs, none is. */
export function openHere<Row extends Placed>(rows: readonly Row[] | null, at: PageAt): readonly Row[] | null {
  const isAbove = rows?.some((row) => under(row, at) !== null) === true;
  return isAbove ? rows.map((row) => ({ ...row, current: false })) : rows;
}
