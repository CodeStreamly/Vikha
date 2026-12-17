// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What signing a person in needs from outside: the sign-in server; `ports.ts` hands it on. */

/** A signed-in session: the tokens the sign-in server gave, never shown to the page. */
export interface Session {
  /** The short-lived token each request is checked with. */
  readonly access: string;
  /** The token that gets a new access token once that one has expired. */
  readonly refresh: string;
}

/** A person as the sign-in server knows them. */
export interface SignedIn {
  readonly id: string;
  readonly email: string;
  /** The name the person's account gives; their email when it gives none. */
  readonly name: string;
  /** The address of the account's photo; null when it gives none. */
  readonly picture: string | null;
  /** Whether the provider vouches that the email is the person's. */
  readonly emailVerified: boolean;
  /** The company domain the account belongs to (a hosted account); null for a personal one. */
  readonly domain: string | null;
  /** The ways the person has signed in through, as the server names them (`google`, or `email` for a password). */
  readonly ways: readonly string[];
}

/** What came of a sign-in: a session, or the reason there is none. */
export type Exchanged =
  { readonly ok: true; readonly session: Session } | { readonly ok: false; readonly reason: string };

/**
 * The copy's sign-in server and the ways it is set up to sign a person in.
 *
 * @remarks
 * A way is a provider's name as the server's settings give it (`google`, `apple`...): the core passes it on and never
 * names one, so another way is one more setting, not a change here.
 */
export interface Identities {
  /** The ways a person may sign in with, as the page offers them; none when sign-in is not set up. */
  ways(): readonly string[];
  /** Where to send the browser to sign in this way; the answer comes back to `back` with a code for this PKCE challenge. */
  startUrl(way: string, back: string, challenge: string): string;
  /** The session for the code the answer brought, proven with the verifier of its challenge. */
  exchange(code: string, verifier: string): Promise<Exchanged>;
  /** The person whose access token this is, checked with the server; null when it refuses the token. */
  person(access: string): Promise<SignedIn | null>;
  /** A new session for the refresh token; null when the server refuses it (signed out, used, expired). */
  renew(refresh: string): Promise<Session | null>;
  /** End the session at the server, so neither of its tokens works again. */
  end(access: string): Promise<void>;
}
