// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A sign-in server in memory for the sign-in tests, and the cookies a browser keeps between requests.
 *
 * @remarks
 * Dana of Acme signs in: the code `code-1` proven with the verifier `secret-1` (the counting secrets' first) gives
 * the session `access-1` / `refresh-1`; `refresh-1` renews it to `access-2` / `refresh-2`.
 */
import type { MemberRights } from '@vikha/domain';
import type { Identities } from '../src/application/ports.ts';
import { doorOf } from '../src/application/signInDoor.ts';
import type {
  Door,
  Exchanged,
  Session,
  SignedIn,
  SignInAnswer,
  SignInAsked,
  SignInProof,
} from '../src/application/signInPorts.ts';
import type { GivenTold } from '../src/domain/rolesTold.ts';
import { memberByEmail } from '../src/domain/team.ts';
import type { HttpAnswer } from '../src/infrastructure/http.ts';
import { SupabaseIdentities } from '../src/infrastructure/supabase/identities.ts';
import { answersInTurn } from './http.ts';

/** The person the fake server knows. */
export function makeSignedIn(overrides: Partial<SignedIn> = {}): SignedIn {
  return {
    ...{ id: 'person-1', email: 'dana@acme.example', name: 'Dana', picture: null, emailVerified: true },
    ...{ domain: null, ways: ['google'] },
    ...overrides,
  };
}

/** A person as Supabase Auth answers `GET /user` for them: Dana, with the full name her provider gave. */
export function makeAuthUser(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return { id: 'person-1', email: 'dana@acme.example', user_metadata: { full_name: 'Dana Reyes' }, ...overrides };
}

/**
 * A Google account as Supabase Auth answers `GET /user` for it: Dana's name and photo, the moment Auth confirmed her
 * email, and the identity Google gave, with her company's domain.
 */
export function makeGoogleAccount(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    email_confirmed_at: '2026-12-17T10:00:00Z',
    user_metadata: { full_name: 'Dana Reyes', picture: 'https://photos.acme.example/dana.png' },
    identities: [{ provider: 'google', identity_data: { custom_claims: { hd: 'acme.example' } } }],
    ...overrides,
  };
}

/** Hears of a renewed session and keeps nothing. */
export const unheard = (): void => undefined;

/** The first session Dana gets. */
export function makeSession(overrides: Partial<Session> = {}): Session {
  return { access: 'access-1', refresh: 'refresh-1', ...overrides };
}

/**
 * A sign-in server in memory: Dana's code, her live access tokens, the refresh tokens it renews, the sessions ended.
 */
export class MemoryIdentities implements Identities {
  /** None: each answer comes to the address its sign-in began at. */
  readonly returns = null;
  /** The live access tokens and whose they are. */
  readonly live = new Map<string, SignedIn>();
  /** The refresh tokens it still renews, and the session each gives. */
  readonly renewals = new Map<string, Session>([
    ['refresh-1', makeSession({ access: 'access-2', refresh: 'refresh-2' })],
  ]);
  /** The access tokens whose sessions were ended. */
  readonly ended: string[] = [];
  /** The access tokens it was asked about, one entry a check. */
  readonly checked: string[] = [];
  /** Each answer a browser brought back, and the proof it was brought with. */
  readonly answered: (readonly [SignInAnswer, SignInProof])[] = [];
  /** What each sign-in was begun with. */
  readonly begun: SignInAsked[] = [];
  /** The account that signs in with `code-1`. */
  readonly #account: SignedIn;

  /** The server with this account behind its code (Dana's by default). */
  constructor(account: SignedIn = makeSignedIn()) {
    this.#account = account;
  }

  /** One way of signing in: the account provider the server is set up with. */
  ways(): readonly string[] {
    return ['google'];
  }

  /** Its authorize address for the way, carrying where to come back and the challenge. */
  startUrl(way: string, back: string, asked: SignInAsked): string {
    this.begun.push(asked);
    return `https://signin.acme.example/authorize?with=${way}&back=${encodeURIComponent(back)}&challenge=${asked.challenge}`;
  }

  /** Dana's session for `code-1` proven with `secret-1`; any other is refused. */
  exchange(answer: SignInAnswer, proof: SignInProof): Promise<Exchanged> {
    this.answered.push([answer, proof]);
    const [{ code }, { verifier }] = [answer, proof];
    if (code !== 'code-1' || verifier !== 'secret-1')
      return Promise.resolve({ ok: false, reason: 'The code is not valid' });
    this.live.set('access-1', this.#account);
    return Promise.resolve({ ok: true, session: makeSession() });
  }

  /** Whose live access token this is. */
  person(access: string): Promise<SignedIn | null> {
    this.checked.push(access);
    return Promise.resolve(this.live.get(access) ?? null);
  }

  /** The session the refresh token gives, once. */
  renew(refresh: string): Promise<Session | null> {
    const renewed = this.renewals.get(refresh) ?? null;
    this.renewals.delete(refresh);
    if (renewed !== null) this.live.set(renewed.access, this.#account);
    return Promise.resolve(renewed);
  }

  /** End the session: its access token stops working and nothing renews it. */
  end(access: string): Promise<void> {
    this.ended.push(access);
    this.live.delete(access);
    this.renewals.clear();
    return Promise.resolve();
  }
}

/** These identities asked of Supabase's own adapter from now on, its server giving these answers in turn. */
export function answeredBy(identities: MemoryIdentities, ...given: HttpAnswer[]): void {
  const auth = { browser: 'https://signin.acme.example', server: 'https://signin.acme.example', key: 'anon-key' };
  const asked = new SupabaseIdentities({ ...auth, ways: ['google'] }, answersInTurn(...given)[0]);
  identities.person = (access) => asked.person(access);
  identities.renew = (refresh) => asked.renew(refresh);
}

/**
 * What the browser brings back from a sign-in: Dana's code, to the copy's own address, with the state it was sent with.
 */
export function makeAnswer(overrides: Partial<SignInAnswer> = {}): SignInAnswer {
  return { code: 'code-1', state: 'secret-2', back: 'https://vikha.local/auth/back', ...overrides };
}

/** The `name=value` pairs a Set-Cookie header (the client joins several with commas) sets, in order. */
export function cookiesSet(header: string | undefined): string[] {
  return (header ?? '').split(/,\s*(?=vikha_)/u).filter((cookie) => cookie !== '');
}

/** The Cookie header a browser sends after these Set-Cookie lines: each live cookie's name and value. */
export function cookieHeader(set: readonly string[]): string {
  return set
    .filter((cookie) => !cookie.includes('Max-Age=0'))
    .map((cookie) => cookie.split(';')[0] ?? '')
    .join('; ');
}

/** An address on nobody's team. */
export function makeStrangerEmail(): string {
  return 'omar@elsewhere.example';
}

/** What a session says an owner may do: all of it. */
const OWNERS: MemberRights & GivenTold = {
  ...{ role: 'owner', access: {}, state: 'active' },
  ...{ word: 'owner', roles: [], except: [] },
};

/** Dana as a workspace knows her: dev-1 on the team, its owner, no photo; `over` changes some of it. */
export function makeViewerNamed(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const shown = { name: 'Dana', email: 'dana@acme.example', picture: null };
  return { ...shown, member: 'dev-1', role: 'owner', ...over };
}

/** The person a session names: Dana, the workspace's owner, with what she may do, making projects too; `over` changes some of it. */
export function makePersonNamed(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return { ...makeViewerNamed(), rights: OWNERS, roles: [], newProjects: true, ...over };
}

/**
 * The session answer for Dana (dev-1) signed in as the workspace's owner, on the copy's own machine (Google and the
 * name offered), the copy not empty.
 */
export function makeOwnerSession(): [number, unknown] {
  return [200, { person: makePersonNamed(), ways: ['google', 'name'], empty: false, names: [] }];
}

/** What a sign-in is proven by: the counting secrets' first three. */
export function makeProof(overrides: Partial<SignInProof> = {}): SignInProof {
  return { verifier: 'secret-1', state: 'secret-2', nonce: 'secret-3', ...overrides };
}

/** No. */
const no = (): Promise<boolean> => Promise.resolve(false);

/** A copy that holds a workspace, where nobody belongs beside its own people, and nobody is invited. */
export const NOBODY = { isSignUpOpen: false, namedOwner: null, holdsNone: no, belongs: no, isInvited: no };

/** The door of a copy that lets in the people of its team, as one whose people were never invited one by one. */
export function teamDoor(copy: Parameters<typeof doorOf>[0]): Door {
  const belongs = async (email: string): Promise<boolean> => memberByEmail(await copy.team(), email) !== null;
  return doorOf(copy, { ...NOBODY, belongs });
}

/** A copy's door that admits anyone. */
export function anyone(): Promise<null> {
  return Promise.resolve(null);
}
