// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What letting outside AI clients in needs from outside: the store, secrets and now; `ports.ts` hands them on. */
import type { AgentClient, Grant, IssuedCode, IssuedToken, KeptCode, KeptToken } from '../domain/access.ts';

/** The outside AI clients the copy let in: clients, grants, one-time codes and tokens (codes and tokens as digests). */
export interface AgentAccessStore {
  /** Keep a client that registered. */
  addClient(client: AgentClient): Promise<void>;
  /** The client with this id; null when none registered with it. */
  client(id: string): Promise<AgentClient | null>;
  /** Keep a one-time code just issued. */
  keepCode(code: IssuedCode): Promise<void>;
  /** The code with this digest, redeemed or not; null when none was issued. */
  code(digest: string): Promise<KeptCode | null>;
  /** Start the grant and keep its first tokens for the code, at once; false, keeping nothing, if it was redeemed. */
  redeem(code: string, grant: Grant, tokens: readonly IssuedToken[]): Promise<boolean>;
  /** The token with this digest, with its grant; null when none was issued. */
  token(digest: string): Promise<KeptToken | null>;
  /** Revoke the refresh token and keep the new ones of its grant at once; false, keeping nothing, if it was revoked. */
  rotate(refresh: string, tokens: readonly IssuedToken[]): Promise<boolean>;
  /** Revoke the grant with every token of it. */
  revokeGrant(id: string): Promise<void>;
}

/** Unguessable values and their one-way digests. */
export interface Secrets {
  /** A new random id, a UUID. */
  id(): string;
  /** A new secret of 256 random bits, URL-safe. */
  secret(): string;
  /** The SHA-256 of the text, in hex: the form a code or a token is kept in. */
  digest(text: string): string;
  /** The PKCE S256 challenge of a verifier: the base64url of its SHA-256. */
  challenge(verifier: string): string;
}

/** Now, as a moment. */
export interface Moment {
  /** Seconds since the epoch, whole. */
  seconds(): number;
}
