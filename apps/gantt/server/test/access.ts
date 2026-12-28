// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Fakes for letting outside AI clients in: the store in memory (`memoryAccess.ts`), secrets that count up, and a clock that stands still
 * until a test moves it.
 *
 * @remarks
 * The fake secrets are readable on purpose: the n-th secret is `secret-n`, a digest is `sha:` and the text, and the
 * challenge of a verifier is its first 43 characters, so a test writes out every value it expects.
 */
import assert from 'node:assert/strict';
import type { AgentAccess } from '../src/application/access.ts';
import type { AccessParts } from '../src/application/access.ts';
import { agentAccessOver, type Connections } from '../src/application/connections.ts';
import type { Moment, Secrets } from '../src/application/ports.ts';
import type { TokenService, Verified } from '../src/application/tokens.ts';
import { AccessRefused, type AgentClient, type CodePlace, type KeptToken } from '../src/domain/access.ts';
import { RefusedError } from '../src/domain/recording.ts';
import { makeAuthorizationAsk, makeGrant, makeRegistration, makeTokenAsk, RESOURCE } from './factories.ts';
import { MemoryAccess } from './memoryAccess.ts';

/** Secrets that count up: `client-1`, `secret-1`, and digests anyone can read. */
export class CountingSecrets implements Secrets {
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

/** What a store in a copy that holds no workspace rejects a write with. */
export function emptyCopyRefusal<T>(): Promise<T> {
  return Promise.reject(new RefusedError('This copy holds no workspace yet: sign in to make one, then do this again'));
}

/** A store in a copy that holds no workspace: registering is refused with why. */
export class EmptyCopyAccess extends MemoryAccess {
  override addClient = (): Promise<void> => emptyCopyRefusal();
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
export function accessOver(): {
  readonly access: AgentAccess;
  readonly tokens: TokenService;
  readonly connections: Connections;
} {
  const { access, tokens, connections } = makeAccess();
  return { access, tokens, connections };
}

/** The access use cases over this store (an empty one by default), counting secrets and a stopped clock, with each part to look into. */
export function makeAccess(store: MemoryAccess = new MemoryAccess()): {
  readonly access: AgentAccess;
  readonly tokens: TokenService;
  readonly connections: Connections;
  readonly store: MemoryAccess;
  readonly moment: StoppedMoment;
} {
  const moment = new StoppedMoment();
  const parts: AccessParts = { store, whole: store, secrets: new CountingSecrets(), moment };
  return { ...agentAccessOver(parts), store, moment };
}

/** What the clients of a workspace are listed and moved by, over an empty store. */
export function makeConnectionParts(): Pick<AccessParts, 'store' | 'whole' | 'moment'> {
  const store = new MemoryAccess();
  return { store, whole: store, moment: new StoppedMoment() };
}

/** The first workspace as a code lets a client into it: to read, by nobody, unless changed. */
export function makeCodePlace(over: Partial<CodePlace> = {}): CodePlace {
  return { workspace: 'workspace-1', rights: 'read', person: null, ...over };
}

/** What the first access token opens: the first workspace, to read, for an hour, unless changed. */
export function makeVerified(over: Partial<Verified> = {}): Verified {
  return {
    client: 'client-1',
    resource: RESOURCE,
    rights: 'read',
    grants: [makeGrant()],
    expiresAt: 1_800_003_600,
    isUsed: false,
    digest: 'sha:secret-2',
    ...over,
  };
}

/** The refusal the promise rejects with, as its code and description. */
export async function refusedAs(promise: Promise<unknown>): Promise<[string, string]> {
  const refused = await refusalOf(promise);
  return [refused.code, refused.message];
}

/** The refresh the first client sends with this refresh token. */
export function refreshing(token: string): ReturnType<typeof makeTokenAsk> {
  return makeTokenAsk({ code: undefined, verifier: undefined, refreshToken: token });
}

/** The use cases with the Acme Agent registered as `client-1`. */
export async function registered(): Promise<ReturnType<typeof makeAccess>> {
  const made = makeAccess();
  await made.access.register(makeRegistration());
  return made;
}

/** The same once the person allowed it these places, the first workspace to read unless given: the code is `secret-1`. */
export async function allowed(places = [makeCodePlace()]): Promise<ReturnType<typeof makeAccess>> {
  const made = await registered();
  await made.access.allow(await made.access.check(makeAuthorizationAsk(), RESOURCE), places);
  return made;
}

/** The same once it exchanged its code: the access token is `secret-2`, the refresh token `secret-3`. */
export async function connected(places = [makeCodePlace()]): Promise<ReturnType<typeof makeAccess>> {
  const made = await allowed(places);
  await made.tokens.exchange(makeTokenAsk());
  return made;
}
