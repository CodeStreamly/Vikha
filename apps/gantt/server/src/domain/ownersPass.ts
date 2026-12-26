// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The last time a workspace's owner passed the test of the copy's sign-in from it (#237), kept in its settings.
 *
 * @remarks
 * The client is one for the whole copy and names only whoever passed last. On a copy on its own machine each workspace
 * is another person's, so each keeps its own owner's pass beside it.
 */

/** A passed test: of which client, by which account, its address and company in lower case, and when. */
export interface OwnersPass {
  /** The client's id. */
  readonly client: string;
  readonly name: string;
  readonly email: string;
  /** The company the account is of; null when of none. */
  readonly domain: string | null;
  /** ISO 8601 with its zone. */
  readonly at: string;
}

/** The account that passed. */
type Passing = Pick<OwnersPass, 'name' | 'email' | 'domain'>;

/** The client in use, as a pass is held against it. */
interface UsedClient {
  readonly id: string;
  readonly audience: { readonly kind: 'company'; readonly domain: string } | { readonly kind: 'anyone' };
  readonly set: { readonly at: string };
  readonly tested: { readonly at: string } | null;
}

/** The pass of the client in use by this account: at the moment the client names, when it was set where it names none. */
export function passOf({ name, email, domain }: Passing, { id, set, tested }: UsedClient): OwnersPass {
  const at = (tested ?? set).at;
  return { client: id, name, email: email.toLowerCase(), domain: domain?.toLowerCase() ?? null, at };
}

/** Who passed and when, while the pass is of the client in use and it lets that account in; null otherwise. */
export function passStanding(
  pass: OwnersPass | undefined,
  { id, audience }: Pick<UsedClient, 'id' | 'audience'>,
): Pick<OwnersPass, 'name' | 'email' | 'at'> | null {
  if (pass?.client !== id) return null;
  const { name, email, domain, at } = pass;
  return audience.kind === 'anyone' || audience.domain === domain ? { name, email, at } : null;
}

/** Whether the pass kept is of the same client by the same account, whenever it was. */
export function isSamePass(kept: OwnersPass | undefined, pass: OwnersPass): boolean {
  return kept?.client === pass.client && kept.email === pass.email && kept.domain === pass.domain;
}
