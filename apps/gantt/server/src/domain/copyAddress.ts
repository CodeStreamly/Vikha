// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The addresses of a copy: which host names never leave its machine, and where the provider's answer to a sign-in with
 * the copy's own client, or to connecting a calendar with it (#427), may come.
 */

import { CopyHosts } from './copyHosts.ts';

/** The names of the machine itself. */
const OWN = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The endings of names that never leave the machine or its network. */
const ENDINGS = ['.local', '.localhost', '.test'];

/** Whether the host name is the machine's own or a name that never leaves it. */
export function isLocalHost(host: string): boolean {
  return OWN.has(host) || ENDINGS.some((ending) => host.endsWith(ending));
}

/**
 * Where answers to a sign-in come: the one address registered at the provider, every address the copy is opened at,
 * and its host names, whose workspaces' names are its own too (#385).
 */
export interface ReturnAddresses {
  readonly registered: string;
  readonly own: readonly string[];
  readonly hosts: CopyHosts;
}

/** The address answers come to at this origin. */
function backAt(origin: string): string {
  return `${origin}/auth/back`;
}

/** Where the answer to connecting a calendar goes on to, on the origin it was begun at. */
export const CALENDAR_BACK = '/auth/calendar';

/** Whether answers may come to this origin: one of the copy's own, or of its workspaces' names, over https. */
function isOrigin({ own, hosts }: ReturnAddresses, origin: string): boolean {
  if (own.includes(backAt(origin))) return true;
  const { hostname } = new URL(origin);
  return hosts.placeOf(hostname) !== null && origin === `https://${hostname}`;
}

/** Whether answers may come to this address: a sign-in's or a calendar's, on an origin of the copy. */
export function isReturn(addresses: ReturnAddresses, address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { origin } = new URL(address);
  const isBack = address === backAt(origin) || address === `${origin}${CALENDAR_BACK}`;
  return isBack && isOrigin(addresses, origin);
}

/**
 * Where answers come to a copy that answers these host names, in lower case, and its own machine at this port.
 *
 * @remarks
 * A provider takes no `.local` name, so a copy on its own machine registers 127.0.0.1; one on the internet registers
 * the first of its names that is public. Every name but the machine's own is reached over https at its usual port.
 */
export function returnAddresses(listed: readonly string[], port: string): ReturnAddresses {
  const hosts = new CopyHosts(listed);
  const here = backAt(new URL(`http://127.0.0.1:${port}`).origin);
  const named = backAt(new URL(`http://localhost:${port}`).origin);
  const main = hosts.names.find((host) => !isLocalHost(host));
  const registered = main === undefined ? here : backAt(`https://${main}`);
  return { registered, own: [here, named, ...hosts.names.map((host) => backAt(`https://${host}`))], hosts };
}
