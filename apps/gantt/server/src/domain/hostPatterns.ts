// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of the patterns a copy's settings list (`*.` before a name, `copyHosts.ts`) give its workspaces host names:
 * every one, or only those under names that never leave the machine or its network.
 *
 * @security the browser's sign-ins - under a pattern that counts they are sent to every name one label under the
 * copy's own, so a copy at a public name has one only where its operator asked for it
 */
import { isLocalHost } from './copyAddress.ts';
import { EVERY } from './copyHosts.ts';

/** The patterns that count: those under local names (`isLocalHost`), or all. */
export type PatternScope = 'local' | 'all';

/** The names and patterns listed, in lower case, without the patterns outside the scope; their order is kept. */
export function hostsWithin(listed: readonly string[], scope: PatternScope): string[] {
  const isKept = (host: string): boolean => !host.startsWith(EVERY) || isLocalHost(host.slice(EVERY.length));
  return scope === 'all' ? [...listed] : listed.filter(isKept);
}
