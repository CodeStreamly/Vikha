// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Fakes for letting outside AI clients in: the store in memory, secrets that count up, and a clock that stands still
 * until a test moves it.
 *
 * @remarks
 * The fake secrets are readable on purpose: the n-th secret is `secret-n`, a digest is `sha:` and the text, and the
 * challenge of a verifier is its first 43 characters, so a test writes out every value it expects.
 */
import assert from 'node:assert/strict';
import { AgentAccess, type AccessParts } from '../src/application/access.ts';
import type { AgentAccessStore, Moment, Secrets } from '../src/application/ports.ts';
import { TokenService } from '../src/application/tokens.ts';
import {
  AccessRefused,
  type AgentClient,
  type Grant,
  type IssuedCode,
  type IssuedToken,
  type KeptCode,
  type KeptToken,
} from '../src/domain/access.ts';

/** Secrets that count up: `client-1`, `secret-1`, and digests anyone can read. */
class CountingSecrets implements Secrets {
  #ids = 0;
  #secrets = 0;

  /** `client-1`, `client-2`... */
  id(): string {
    this.#ids += 1;
    return `client-${String(this.#ids)}`;
  }

  /** `secret-1`, `secret-2`... */
  secret(): string {
    this.#secrets += 1;
    return `secret-${String(this.#secrets)}`;
  }

  /** `sha:` and the text. */
  digest(text: string): string {
    return `sha:${text}`;
  }

  /** The verifier's first 43 characters. */
  challenge(verifier: string): string {
    return verifier.slice(0, 43);
  }
}

/** A clock standing at a second until a test moves it: 1 800 000 000 (15 Jan 2027) unless given. */
export class StoppedMoment implements Moment {
  at: number;

  /** Standing at this second. */
  constructor(at = 1_800_000_000) {
    this.at = at;
  }

  /** The second it stands at. */
  seconds(): number {
    return this.at;
  }
}

/** A token in memory: as issued, and whether it was revoked by itself. */
interface MemoryToken extends IssuedToken {
  isRevoked: boolean;
}

/** The clients, codes, grants and tokens in memory, each change all at once as the database's transactions are. */
export class MemoryAccess implements AgentAccessStore {
  readonly clients = new Map<string, AgentClient>();
  readonly codes = new Map<string, IssuedCode & { grant: string | null }>();
  readonly grants = new Map<string, Grant & { isRevoked: boolean }>();
  readonly tokens = new Map<string, MemoryToken>();

  /** Keep the client. */
  addClient(client: AgentClient): Promise<void> {
    this.clients.set(client.id, client);
    return Promise.resolve();
  }

  /** The client, or null. */
  client(id: string): Promise<AgentClient | null> {
    return Promise.resolve(this.clients.get(id) ?? null);
  }

  /** Keep the code, not redeemed. */
  keepCode(code: IssuedCode): Promise<void> {
    this.codes.set(code.digest, { ...code, grant: null });
    return Promise.resolve();
  }

  /** The code with the grant it started, or null. */
  code(digest: string): Promise<KeptCode | null> {
    const kept = this.codes.get(digest);
    if (kept === undefined) return Promise.resolve(null);
    return Promise.resolve(kept);
  }

  /** Start the grant and keep the tokens unless the code was redeemed. */
  redeem(code: string, grant: Grant, tokens: readonly IssuedToken[]): Promise<boolean> {
    const kept = this.codes.get(code);
    if (kept?.grant !== null) return Promise.resolve(false);
    this.codes.set(code, { ...kept, grant: grant.id });
    this.grants.set(grant.id, { ...grant, isRevoked: false });
    return this.#keep(tokens);
  }

  /** The token with its grant, revoked when either is, or null. */
  token(digest: string): Promise<KeptToken | null> {
    const kept = this.tokens.get(digest);
    const grant = kept === undefined ? undefined : this.grants.get(kept.grant);
    if (kept === undefined || grant === undefined) return Promise.resolve(null);
    const { isRevoked, ...rest } = grant;
    const isEitherRevoked = kept.isRevoked || isRevoked;
    return Promise.resolve({ kind: kept.kind, expiresAt: kept.expiresAt, isRevoked: isEitherRevoked, grant: rest });
  }

  /** Revoke the refresh token and keep the new ones unless it was revoked. */
  rotate(refresh: string, tokens: readonly IssuedToken[]): Promise<boolean> {
    const kept = this.tokens.get(refresh);
    if (kept?.isRevoked !== false) return Promise.resolve(false);
    kept.isRevoked = true;
    return this.#keep(tokens);
  }

  /** Keep the tokens, none revoked. */
  #keep(tokens: readonly IssuedToken[]): Promise<boolean> {
    for (const token of tokens) this.tokens.set(token.digest, { ...token, isRevoked: false });
    return Promise.resolve(true);
  }

  /** Revoke the grant. */
  revokeGrant(id: string): Promise<void> {
    const grant = this.grants.get(id);
    if (grant !== undefined) this.grants.set(id, { ...grant, isRevoked: true });
    return Promise.resolve();
  }
}

/** What a store whose database is down answers: a rejection. */
function down<T>(): Promise<T> {
  return Promise.reject(new Error('The database is down'));
}

/** A store whose database is down: registering, reading a client and reading a token reject. */
export class DownAccess extends MemoryAccess {
  override addClient = down<void>;
  override client = down<AgentClient | null>;
  override token = down<KeptToken | null>;
}

/** The refusal the promise rejects with; fails the test when it resolves or rejects with anything else. */
export async function refusalOf(promise: Promise<unknown>): Promise<AccessRefused> {
  const refused = await promise.then(
    () => new Error('not refused'),
    (error: unknown) => error,
  );
  assert.ok(refused instanceof AccessRefused);
  return refused;
}

/** The access services the HTTP tests serve: over an empty store, counting secrets and a stopped clock. */
export function accessOver(): { readonly access: AgentAccess; readonly tokens: TokenService } {
  const { access, tokens } = makeAccess();
  return { access, tokens };
}

/** The access use cases over this store (an empty one by default), counting secrets and a stopped clock, with each part to look into. */
export function makeAccess(store: MemoryAccess = new MemoryAccess()): {
  readonly access: AgentAccess;
  readonly tokens: TokenService;
  readonly store: MemoryAccess;
  readonly moment: StoppedMoment;
} {
  const moment = new StoppedMoment();
  const parts: AccessParts = { store, secrets: new CountingSecrets(), moment };
  return { access: new AgentAccess(parts), tokens: new TokenService(parts), store, moment };
}
