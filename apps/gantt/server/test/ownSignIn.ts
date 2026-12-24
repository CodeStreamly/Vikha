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
import type { CopyClients, SignInSessions } from '../src/application/ports.ts';
import type {
  Beginning,
  BegunSession,
  KeptClient,
  CopyClient,
  NotSignedIn,
  OwnSession,
  SessionPerson,
} from '../src/application/signInPorts.ts';
import { GoogleIdentities } from '../src/infrastructure/google/identities.ts';
import { SignInReturns } from '../src/application/signInReturns.ts';
import { returnAddresses } from '../src/domain/copyAddress.ts';
import { Sealer } from '../src/infrastructure/sealing.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';
import { makeKey } from './workspaces.ts';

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
  /** What the token's answer holds beside the token: the scopes granted, a lasting key. */
  grants: Readonly<Record<string, string>> = {};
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
    const held = { access_token: 'provider-access', token_type: 'Bearer', expires_in: 3599, ...this.grants };
    return Response.json({ ...held, id_token: token });
  };
}

/** The provider's keys, and another pair no key set names; made once, since making an RSA pair is slow. */
const KEYS = generateKeyPair('RS256');
const FORGED = generateKeyPair('RS256');

/** The copy's sessions in memory: an address belongs to the first account that came with it. */
export class MemorySessions implements SignInSessions {
  /** The sessions kept, by the digest of their token. */
  readonly kept = new Map<string, OwnSession>();
  /** The account each address belongs to. */
  readonly accounts = new Map<string, string>();
  /** The id of the client the copy keeps. */
  client = 'client-1';
  /** How many sessions were ever begun. */
  begun = 0;

  /** Whose the address is. */
  accountWith(email: string): Promise<string | null> {
    return Promise.resolve(this.accounts.get(email) ?? null);
  }

  /** Keep it, unless its client is gone or its address is another account's. */
  begin(digest: string, { client, ...session }: BegunSession): Promise<Beginning> {
    const { id, email } = session.person;
    if (client !== this.client) return Promise.resolve('client gone');
    if ((this.accounts.get(email) ?? id) !== id) return Promise.resolve('address of another account');
    this.accounts.set(email, id);
    this.kept.set(digest, session);
    this.begun += 1;
    return Promise.resolve('begun');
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

/** The copy's client in memory. */
export class MemoryClients implements CopyClients {
  client: KeptClient | null;
  /** What every change waits for. */
  until: Promise<undefined> = Promise.resolve(undefined);

  /** Keeping this client, or none. */
  constructor(client: KeptClient | null = null) {
    this.client = client;
  }

  /** The client kept. */
  kept(): Promise<KeptClient | null> {
    return Promise.resolve(this.client);
  }

  /** Keep this one. */
  async keep(client: CopyClient): Promise<KeptClient> {
    await this.until;
    this.client = client;
    return client;
  }

  /** Keep none. */
  async remove(): Promise<void> {
    await this.until;
    this.client = null;
  }
}

/** The session the copy gives first: the counting secrets' first token. */
export const FIRST = { ok: true, session: { access: 'secret-1', refresh: 'secret-1' } };

/** The refusal of an address Google does not answer for. */
export function makeUnvouched(email: string): NotSignedIn {
  return {
    ok: false,
    reason: `Google answers only for Gmail and Google Workspace addresses, so it cannot say that ${email} is yours; sign in with one of those, or ask the owner of this copy to allow this account`,
    why: 'address not vouched for',
    account: email,
  };
}

/** The answers of a local copy opened at `https://vikha.local`, its workspaces under it, and at port 63300 of its machine, timed by this clock. */
export function makeReturns(
  moment = new StoppedMoment(NOW),
  hosts: readonly string[] = ['vikha.local', '*.vikha.local'],
): SignInReturns {
  return new SignInReturns(returnAddresses(hosts, '63300'), new Sealer(makeKey()), moment);
}

/** What the adapter works with: sessions in memory, counting secrets, a stopped clock and a local copy's answers. */
export function makeOwnParts({
  sessions = new MemorySessions(),
  moment = new StoppedMoment(NOW),
}: Partial<{ sessions: MemorySessions; moment: StoppedMoment }> = {}): ConstructorParameters<
  typeof GoogleIdentities
>[1] {
  return { sessions, moment, secrets: new CountingSecrets(), returns: makeReturns(moment) };
}

/** The adapter over this provider, with everything it keeps to and its clock. */
export function makeGoogle(
  provider = new MemoryProvider(),
  {
    client = makeCopyClient(),
    sessions = new MemorySessions(),
  }: Partial<{ client: KeptClient; sessions: MemorySessions }> = {},
): { google: GoogleIdentities; sessions: MemorySessions; moment: StoppedMoment } {
  const moment = new StoppedMoment(NOW);
  const parts = makeOwnParts({ sessions, moment });
  return { google: new GoogleIdentities(client, parts, provider.fetch), sessions, moment };
}
