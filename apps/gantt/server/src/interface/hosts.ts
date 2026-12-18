// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the copy lives on its own machine: every host name it answers (`ALLOWED_HOSTS`, with `127.0.0.1` and
 * `localhost`) is local.
 *
 * @remarks
 * A local copy is entered by name (`who.ts`); a copy that answers any public name only signs in. Decided from the
 * copy's own setting, never from the Host header a request sends, which anyone can write. Local: `localhost`,
 * `127.0.0.1`, `[::1]` (as a URL writes it), and names under `.local`, `.localhost` and `.test`, which no public name
 * can be (`.localhost` and `.test` are reserved by RFC 6761, `.local` by RFC 6762).
 *
 * @security anyone who reaches the copy - a copy that answers a public name never lets anyone in by name, whatever
 * host a request names.
 */
import type { MiddlewareHandler } from 'hono';
import type { Bound, Ctx } from './answering.ts';

/** The names of the machine itself. */
const OWN = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The endings of names that never leave the machine or its network. */
const ENDINGS = ['.local', '.localhost', '.test'];

/** Whether the host name is the machine's own or a name that never leaves it. */
function isLocalHost(host: string): boolean {
  return OWN.has(host) || ENDINGS.some((ending) => host.endsWith(ending));
}

/** Every request learns whether the copy answering it, on these host names, is local. */
export function localCopy(hosts: ReadonlySet<string>): MiddlewareHandler<Bound> {
  const isLocal = [...hosts].every((host) => isLocalHost(host.toLowerCase()));
  return async (c, next) => {
    c.set('isLocalCopy', isLocal);
    await next();
  };
}

/** Whether the copy answering the request is local. */
export function isLocalCopy(c: Ctx): boolean {
  return c.get('isLocalCopy') === true;
}
