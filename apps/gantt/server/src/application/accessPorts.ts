// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What letting outside AI clients and people in needs from outside: the store, secrets, now and marks; `ports.ts` hands them on. */
import type { AgentClient, Connection, Grant, IssuedCode, IssuedToken, KeptCode, KeptToken } from '../domain/access.ts';

/** The outside AI clients the copy let in: clients, grants, one-time codes and tokens (codes and tokens as digests). */
export interface AgentAccessStore {
  /** Keep a client that registered; one kept already stays as it is. */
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
  /** Revoke the grant with every token of it; false when no grant of this id was live. */
  revokeGrant(id: string): Promise<boolean>;
  /** Every live grant with its client's name, the oldest first. */
  connections(): Promise<Connection[]>;
  /** Give the live grant these rights; false when no grant of this id is live. */
  setRights(id: string, rights: Connection['rights']): Promise<boolean>;
  /** A token of the grant called the MCP entry at this moment. */
  used(id: string, at: number): Promise<void>;
}

/** What an agent holds: the workspace's agent key, a token of a grant, or a one-time code. */
export type CredentialKind = 'key' | 'token' | 'code';

/** Which of the copy's workspaces the agents' credentials are of. */
export interface AgentWorkspaces {
  /** The id of the workspace the credential kept as this digest is of; null when none is kept. */
  of(kind: CredentialKind, digest: string): Promise<string | null>;
  /** The id of the copy's oldest workspace, whoever made it; null when the copy holds none. */
  oldest(): Promise<string | null>;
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

/** The copy's mark of what the state of a sign-in holds, so only a state this copy made leads anywhere. */
export interface ReturnMarks {
  /** This copy's mark of the text. */
  markReturn(text: string): string;
  /** Whether this is the copy's mark of the text. */
  isReturnMark(text: string, mark: string): boolean;
}
