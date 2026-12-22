// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The addresses of a copy: which host names never leave its machine, and where the provider's answer to a sign-in with
 * the copy's own client may come.
 */

/** The names of the machine itself. */
const OWN = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The endings of names that never leave the machine or its network. */
const ENDINGS = ['.local', '.localhost', '.test'];

/** Whether the host name is the machine's own or a name that never leaves it. */
export function isLocalHost(host: string): boolean {
  return OWN.has(host) || ENDINGS.some((ending) => host.endsWith(ending));
}

/** Where answers to a sign-in come: the one address registered at the provider, and every address the copy is opened at. */
export interface ReturnAddresses {
  readonly registered: string;
  readonly own: readonly string[];
}

/**
 * Where answers come to a copy that answers these host names, in lower case, and its own machine at this port.
 *
 * @remarks
 * A provider takes no `.local` name, so a copy on its own machine registers 127.0.0.1; one on the internet registers
 * the first of its names that is public. Every name but the machine's own is reached over https at its usual port.
 */
export function returnAddresses(hosts: readonly string[], port: string): ReturnAddresses {
  const back = (origin: string): string => `${origin}/auth/back`;
  const here = back(new URL(`http://127.0.0.1:${port}`).origin);
  const named = back(new URL(`http://localhost:${port}`).origin);
  const main = hosts.find((host) => !isLocalHost(host));
  const registered = main === undefined ? here : back(`https://${main}`);
  return { registered, own: [here, named, ...hosts.map((host) => back(`https://${host}`))] };
}
