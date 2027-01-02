// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How an outside AI client is let in to the copy's MCP entry: the clients it registered, the person's grant, the
 * one-time codes and the tokens, and the rules each must meet (OAuth 2.1 as MCP 2026-07-28 authorization uses it).
 *
 * @remarks
 * Times are seconds since the epoch. Codes and tokens are kept as their SHA-256 only, so a copy of the database lets
 * nobody in.
 */

/** What a client may do in the copy: read only, or read and propose changes. */
export type AgentRights = 'read' | 'propose';

/** Every right a person may give a client, the safer first. */
export const AGENT_RIGHTS: readonly AgentRights[] = ['read', 'propose'];

/** How long a one-time code may wait to be exchanged: five minutes. */
export const CODE_SECONDS = 300;

/** How long an access token works: one hour. */
export const ACCESS_SECONDS = 3600;

/** How long a refresh token works: thirty days. */
export const REFRESH_SECONDS = 2_592_000;

/**
 * How long a refresh token turned over still renews its connection whatever became of the new tokens: thirty seconds.
 *
 * @remarks
 * The windows of one client may ask at once. Later it renews only while none of the tokens it was turned into was used:
 * the client lost the answer then, and the thirty seconds start anew. One sent after that ends the connection.
 */
export const RENEWED_AGAIN_SECONDS = 30;

/** The most redirect URIs a client may register. */
export const MOST_REDIRECTS = 10;

/** A client as it registered: its id, the name it gave and where it may be sent back to. */
export interface AgentClient {
  readonly id: string;
  readonly name: string;
  readonly redirectUris: readonly string[];
}

/** The person who allowed a client, as signed in at the consent: who they are in the workspace, and their name then. */
export interface GrantPerson {
  /** Their sign-in email, lower case: their access is read by it on every call. */
  readonly email: string;
  /** Their name at the consent, as the history shows it. */
  readonly name: string;
}

/** What a person allowed a client in one workspace: its rights there on this resource, until revoked. */
export interface Grant {
  readonly id: string;
  /** The workspace the client works in by it. */
  readonly workspace: string;
  /** The connection it is of: the grants of a client let into several workspaces at once share it. */
  readonly connection: string;
  readonly client: string;
  readonly rights: AgentRights;
  /** The MCP entry the client's tokens are for (RFC 8707), `https://<copy>/mcp`. */
  readonly resource: string;
  /** When the person allowed it. */
  readonly connectedAt: number;
  /** Who allowed it; null for a grant made before grants carried a person, or on a copy without sign-in: the owner's. */
  readonly person: GrantPerson | null;
}

/** A client the copy is connected to, as Settings lists it: by its grant, with its name and rights. */
export interface Connection {
  readonly grant: string;
  readonly name: string;
  readonly connectedAt: number;
  /** When a token of it last called the MCP entry; null until one does. */
  readonly lastUsedAt: number | null;
  readonly rights: AgentRights;
  /** The MCP entry it connected at. */
  readonly resource: string;
  /** Who allowed it; null when no person is recorded, so its agent works with the owner's access. */
  readonly person: GrantPerson | null;
}

/** A grant read with its client's name and when a token of it last called; null until one does. */
export interface UsedGrant extends Grant {
  readonly name: string;
  readonly lastUsedAt: number | null;
}

/** What a one-time code brings a client in one workspace: rights as this person, or, with none, the end of what it had. */
export interface CodePlace {
  readonly workspace: string;
  readonly rights: AgentRights | null;
  /** The person who allowed the client; null on a copy without sign-in. */
  readonly person: GrantPerson | null;
}

/** A one-time code as kept: its digest, what it was issued for, and the PKCE challenge it must answer. */
export interface IssuedCode {
  readonly digest: string;
  /** The connection it starts. */
  readonly connection: string;
  readonly client: string;
  readonly redirectUri: string;
  /** The S256 challenge the client sent: base64url of the verifier's SHA-256. */
  readonly challenge: string;
  readonly resource: string;
  readonly expiresAt: number;
  /** The workspaces it was issued for, each once. */
  readonly places: readonly CodePlace[];
}

/** A code as kept: as issued, and whether it was exchanged already. */
export interface KeptCode extends IssuedCode {
  readonly isUsed: boolean;
}

/** A token's kind: the one that calls `/mcp`, or the one that gets new tokens. */
type TokenKind = 'access' | 'refresh';

/** A token as issued: its digest, its kind and when it stops working. */
export interface IssuedToken {
  readonly digest: string;
  readonly kind: TokenKind;
  readonly expiresAt: number;
}

/**
 * A token as kept: its kind and end, the connection, client and resource it is of, and each grant it works for still.
 *
 * @remarks
 * One that was revoked, or whose every grant was, works for none.
 */
export interface KeptToken extends Pick<Grant, 'connection' | 'client' | 'resource'> {
  readonly kind: TokenKind;
  readonly expiresAt: number;
  /** Whether it called already, or was turned over: its client has it. */
  readonly isUsed: boolean;
  readonly grants: readonly Grant[];
}

/**
 * A request the copy refuses, with the OAuth error code a client reads and a readable description.
 *
 * @remarks
 * `back` is the address that hands the refusal to the client, at its redirect URI; null while the client or the URI
 * is in doubt (OAuth 2.1 §4.1.2.1), or whoever asks did not let the client in themselves: they see the refusal instead.
 */
export class AccessRefused extends Error {
  readonly code: string;
  readonly back: string | null;

  /** A refusal with this OAuth error code and description, and the address that hands it to the client, if any. */
  constructor(code: string, description: string, back: string | null = null) {
    super(description);
    this.name = 'AccessRefused';
    this.code = code;
    this.back = back;
  }
}

/** The host names of this machine a native client listens on for its redirect (RFC 8252 §7.3). */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Whether a URL is on this machine, over plain HTTP. */
function isLoopback(url: URL): boolean {
  return url.protocol === 'http:' && LOOPBACK.has(url.hostname);
}

/**
 * Why a redirect URI may not be registered; null when it may.
 *
 * @remarks
 * HTTPS anywhere, or plain HTTP on this machine only; never a fragment (OAuth 2.1 §2.3.1).
 */
export function redirectProblem(uri: string): string | null {
  if (uri.length > 2000 || !URL.canParse(uri)) return `${uri.slice(0, 80)} is no URL`;
  const url = new URL(uri);
  if (uri.includes('#')) return `${uri} has a fragment`;
  if (url.protocol !== 'https:' && !isLoopback(url)) return `${uri} is neither HTTPS nor on the client’s own machine`;
  return null;
}

/** The URL without its port: a loopback redirect matches on any port (RFC 8252 §7.3). */
function portless(url: URL): string {
  const copy = new URL(url.href);
  copy.port = '';
  return copy.href;
}

/** Whether the client registered this redirect URI: exactly, or on this machine with any port. */
export function isRegisteredRedirect(registered: readonly string[], given: string): boolean {
  if (registered.includes(given)) return true;
  if (!URL.canParse(given) || !isLoopback(new URL(given))) return false;
  const asked = portless(new URL(given));
  return registered.some((uri) => URL.canParse(uri) && isLoopback(new URL(uri)) && portless(new URL(uri)) === asked);
}

/** An S256 challenge: the 43 base64url characters of a SHA-256 (RFC 7636 §4.2). */
export function isChallenge(text: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/u.test(text);
}

/** A PKCE verifier: 43 to 128 unreserved characters (RFC 7636 §4.1). */
export function isVerifier(text: string): boolean {
  return /^[A-Za-z0-9._~-]{43,128}$/u.test(text);
}

/** The widest of these rights, which a connection's tokens carry; each workspace's own are its grant's. */
export function widest(rights: readonly AgentRights[]): AgentRights {
  return rights.includes('propose') ? 'propose' : 'read';
}

/** The scope a grant's tokens carry: `read`, or `read propose`. */
export function scopeOf(rights: AgentRights): string {
  return rights === 'propose' ? 'read propose' : 'read';
}
