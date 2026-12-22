// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The provider of a copy's own client as its adapter meets it, with nothing sent anywhere: a token endpoint that
 * answers with a token signed here, the key set it is checked with, and the copy's sessions in memory.
 *
 * @remarks
 * Dana of Acme signs in with the copy's client `client-1`; the clock stands at 1 800 000 000 (15 Jan 2027).
 */
import { afterEach, beforeEach, vi } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import type { SignInSessions } from '../src/application/ports.ts';
import type { CopyClient, OwnSession, SessionPerson } from '../src/application/signInPorts.ts';
import { GoogleIdentities } from '../src/infrastructure/google/identities.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';

/** The second the fakes' clock stands at. */
export const NOW = 1_800_000_000;

/** For every test of the file, the runtime's clock stands at `NOW` too, since the library reads that one; what a test stubbed goes. */
export function stopTheClock(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW * 1000 });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
}

/** The copy's own client, for Acme's accounts only. */
export function makeCopyClient(overrides: Partial<CopyClient> = {}): CopyClient {
  return {
    id: 'client-1',
    audience: { kind: 'company', domain: 'acme.example' },
    secret: () => 'client-secret-1',
    ...overrides,
  };
}

/** Dana as a session of the copy's own keeps her. */
export function makeSessionPerson(overrides: Partial<SessionPerson> = {}): SessionPerson {
  return {
    ...{ id: 'sub-dana', email: 'dana@acme.example', name: 'Dana Reyes' },
    ...{ picture: 'https://photos.acme.example/dana.png', domain: 'acme.example' },
    ...overrides,
  };
}

/** What the provider signs about Dana for this client and the counting secrets' nonce, good for an hour. */
export function makeClaims(overrides: JWTPayload = {}): JWTPayload {
  return {
    ...{ iss: 'https://accounts.google.com', aud: 'client-1', nonce: 'secret-3', iat: NOW, exp: NOW + 3600 },
    ...{ sub: 'sub-dana', email: 'dana@acme.example', email_verified: true, hd: 'acme.example' },
    ...{ name: 'Dana Reyes', picture: 'https://photos.acme.example/dana.png' },
    ...overrides,
  };
}

/** A request the adapter sent: its address and its form. */
interface Asked {
  readonly url: string;
  readonly form: Record<string, string>;
}

/** What the token endpoint answers instead of a token. */
interface Refusal {
  readonly status: number;
  readonly body: unknown;
}

/** The provider in memory: a token over these claims for any code, its keys, and every request it was sent. */
export class MemoryProvider {
  readonly asked: Asked[] = [];
  /** Answered by the token endpoint in place of a token. */
  refusal: Refusal | null = null;
  /** The token signed by a key the key set does not hold, under the id of one it does. */
  isForged = false;
  /** The id the token names its key by. */
  keyId = 'key-1';
  readonly #claims: JWTPayload;

  /** The provider that says this about whoever signs in. */
  constructor(claims: JWTPayload = makeClaims()) {
    this.#claims = claims;
  }

  /** In place of `fetch`: the token endpoint and the key set, nothing else. */
  readonly fetch = async (url: string, init: { readonly body?: unknown }): Promise<Response> => {
    const form = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : {};
    this.asked.push({ url, form });
    const keys = await KEYS;
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
      return Response.json({
        keys: [{ ...(await exportJWK(keys.publicKey)), kid: 'key-1', alg: 'RS256', use: 'sig' }],
      });
    }
    if (url !== 'https://oauth2.googleapis.com/token') throw new Error(`nothing answers at ${url}`);
    if (this.refusal !== null) return Response.json(this.refusal.body, { status: this.refusal.status });
    const key = this.isForged ? (await FORGED).privateKey : keys.privateKey;
    const token = await new SignJWT(this.#claims).setProtectedHeader({ alg: 'RS256', kid: this.keyId }).sign(key);
    return Response.json({ access_token: 'provider-access', token_type: 'Bearer', expires_in: 3599, id_token: token });
  };
}

/** The provider's keys, and another pair no key set names; made once, since making an RSA pair is slow. */
const KEYS = generateKeyPair('RS256');
const FORGED = generateKeyPair('RS256');

/** The copy's sessions in memory: an address belongs to the first account that came with it. */
export class MemorySessions implements SignInSessions {
  /** The sessions kept, by the digest of their token. */
  readonly kept = new Map<string, OwnSession>();
  readonly #accounts = new Map<string, string>();

  /** Keep it, unless its address is another account's. */
  begin(digest: string, session: OwnSession): Promise<boolean> {
    const { id, email } = session.person;
    if ((this.#accounts.get(email) ?? id) !== id) return Promise.resolve(false);
    this.#accounts.set(email, id);
    this.kept.set(digest, session);
    return Promise.resolve(true);
  }

  /** The session, unless it ended. */
  live(digest: string, now: number): Promise<OwnSession | null> {
    const session = this.kept.get(digest);
    return Promise.resolve(session !== undefined && session.endsAt > now ? session : null);
  }

  /** The session ending later, unless it ended. */
  async extend(digest: string, endsAt: number, now: number): Promise<boolean> {
    const session = await this.live(digest, now);
    if (session !== null) this.kept.set(digest, { ...session, endsAt });
    return session !== null;
  }

  /** The session forgotten. */
  end(digest: string): Promise<void> {
    this.kept.delete(digest);
    return Promise.resolve();
  }
}

/** The session the copy gives first: the counting secrets' first token. */
export const FIRST = { ok: true, session: { access: 'secret-1', refresh: 'secret-1' } };

/** The adapter over this provider, with everything it keeps to and its clock. */
export function makeGoogle(
  provider = new MemoryProvider(),
  client: CopyClient = makeCopyClient(),
): { google: GoogleIdentities; sessions: MemorySessions; moment: StoppedMoment } {
  const [sessions, moment] = [new MemorySessions(), new StoppedMoment(NOW)];
  const parts = { sessions, moment, secrets: new CountingSecrets() };
  return { google: new GoogleIdentities(client, parts, provider.fetch), sessions, moment };
}
