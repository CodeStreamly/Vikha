// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The host names a copy answers (#385): its own, and one per workspace under a name of its own (`acme.vikha.local`
 * under `vikha.local`) where the copy's settings say that every name under it is the copy's too.
 *
 * @remarks
 * The setting is `*.` before a name the copy also answers by itself: `vikha.local,*.vikha.local`. Without it no
 * workspace has a host name, and the copy is as before. The pattern takes one label that may be a workspace's
 * address, nothing deeper; a name the copy lists itself is the copy's own, never a workspace's. A name of one label
 * (`localhost`) takes no pattern: a browser keeps no cookie for every name under it. Which of the patterns a setting
 * lists come here is `hostPatterns.ts`'s to say.
 *
 * @security every request - a host name neither listed nor under a listed pattern stays refused (DNS rebinding)
 */
import { isAddress } from './workspaceAddress.ts';

/** What a setting puts before a name whose every one-label name is the copy's. */
export const EVERY = '*.';

/** Where a request came, on a copy whose workspaces have host names: the name they are under, and which one's it is. */
export interface Place {
  /** The copy's own name, which its workspaces' names are under. */
  readonly base: string;
  /** The workspace's own part of the host name; null at the copy's own. */
  readonly address: string | null;
}

/** The host names a copy answers. */
export class CopyHosts {
  /** The names listed, without the patterns. */
  readonly names: readonly string[];
  readonly #bases: readonly string[];

  /** Over the names and patterns the copy's settings list, in lower case. */
  constructor(listed: readonly string[] | ReadonlySet<string>) {
    const all = [...listed];
    this.names = all.filter((name) => !name.startsWith(EVERY));
    this.#bases = this.names.filter((name) => name.includes('.') && all.includes(`${EVERY}${name}`));
  }

  /** Where this host name is among the workspaces' names; null for a name with none under it, or not the copy's. */
  placeOf(host: string): Place | null {
    if (this.#bases.includes(host)) return { base: host, address: null };
    if (this.names.includes(host)) return null;
    const address = host.slice(0, Math.max(host.indexOf('.'), 0));
    const base = this.#bases.find((name) => host === `${address}.${name}`);
    return base === undefined || !isAddress(address) ? null : { base, address };
  }

  /**
   * Whether this host name is the copy's own and gives no workspaces' names: it has none under it, and lies under no
   * name of the copy's that has.
   */
  givesNone(host: string): boolean {
    return this.names.includes(host) && !this.#bases.some((base) => host === base || host.endsWith(`.${base}`));
  }

  /** The names the copy lists that this host name is or lies under: those an answer from it may write a cookie for. */
  namesOver(host: string): string[] {
    return this.names.filter((name) => host === name || host.endsWith(`.${name}`));
  }

  /** Whether the copy answers this host name. */
  has(host: string): boolean {
    return this.names.includes(host) || this.placeOf(host) !== null;
  }
}
