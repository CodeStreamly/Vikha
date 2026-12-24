// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in with the copy's own Google client: Google asked directly through `openid-client`, the sessions the copy's
 * own.
 *
 * @remarks
 * OpenID Connect's authorization code flow with PKCE, state and nonce, for `openid email profile` only. The library
 * checks the state, the token's issuer, audience, nonce and times, and, asked to (`enableNonRepudiationChecks`), its
 * signature with Google's key set. Google's addresses are its discovery document's (read 2026-12-22), written here so
 * that starting a sign-in asks nothing. Google's own tokens are dropped once the person is known.
 *
 * The browser gets one random token as both of its session's tokens; the copy keeps its digest. A session ends thirty
 * days after it was last renewed: once a day of them is gone its token is refused for access, so it is renewed, which
 * also sets the browser's cookies anew.
 *
 * A client whose secret the copy's key no longer opens still counts as kept: sessions already given are checked as
 * ever, since they need no secret, and nobody new gets in until the secret is entered again.
 *
 * @security the client's secret - opened from its seal here only, sent to Google's token endpoint and nowhere else
 */
import {
  authorizationCodeGrant,
  buildAuthorizationUrl,
  ClientError,
  Configuration,
  customFetch,
  enableNonRepudiationChecks,
  ResponseBodyError,
  type CustomFetch,
  type ServerMetadata,
} from 'openid-client';
import type { Identities, Moment, Secrets, SignInSessions } from '../../application/ports.ts';
import type {
  Admission,
  Exchanged,
  KeptClient,
  NotSignedIn,
  Session,
  SessionPerson,
  SignedIn,
  SignInAnswer,
  SignInAsked,
  SignInProof,
} from '../../application/signInPorts.ts';
import { unvouched } from '../../application/signInRefusals.ts';
import type { SignInReturns } from '../../application/signInReturns.ts';
import { KEPT } from '../../common/kept.ts';
import { CLAIMS, isAnsweredFor, personOf, type Claims } from './claims.ts';

/** Where Google is asked. */
const GOOGLE: ServerMetadata = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: 'https://oauth2.googleapis.com/token',
  jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
};

/** The one way this adapter signs in with. */
const WAY = 'google';

/** How long a session is used before its end is moved again, in seconds: a day. */
const RENEWED_AFTER = 24 * 60 * 60;

/** Told to a person who comes back to a copy whose key no longer opens its client's secret. */
const UNREADABLE = 'This copy can no longer read the secret of its Google client; ask its owner to enter it again';

/** Told to a person whose sign-in the client did not outlive. */
const CHANGED = 'Signing in with Google changed on this copy meanwhile; start the sign-in again';

/** The library's codes for an answer that failed a check, as against one that never came. */
const UNPROVEN: readonly (string | undefined)[] = [
  'OAUTH_INVALID_RESPONSE',
  'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
  'OAUTH_JWT_TIMESTAMP_CHECK_FAILED',
  'OAUTH_KEY_SELECTION_FAILED',
];

/** What the adapter works with: the copy's sessions, its secrets, its clock, and where Google's answers come. */
interface OwnSignInParts {
  readonly sessions: SignInSessions;
  readonly secrets: Secrets;
  readonly moment: Moment;
  readonly returns: SignInReturns;
}

/** The runtime's own `fetch`, as the library calls it. */
const ownFetch: CustomFetch = (url, options) => fetch(url, { ...options, body: options.body ?? null });

/**
 * The refusal an error of the exchange means: Google's own reason, or the check its answer failed.
 *
 * @throws Error when Google could not be asked, naming the library's code; any other error as it came.
 */
function refusalOf(error: unknown): NotSignedIn {
  if (error instanceof ResponseBodyError) return { ok: false, reason: error.error_description ?? error.error };
  if (!(error instanceof ClientError)) throw error;
  const code = String(error.code);
  if (!UNPROVEN.includes(code)) throw new Error(`Google could not be asked (${code})`, { cause: error });
  return { ok: false, reason: `Google's answer did not pass the checks (${code}); start the sign-in again` };
}

/** The person as signed in with Google, their address proven. */
function signedIn(person: SessionPerson): SignedIn {
  return { ...person, emailVerified: true, ways: [WAY] };
}

/** The refusal of an address known as another account's. */
function anothers(email: string): NotSignedIn {
  const reason = `${email} is known here as another Google account; ask the owner of this copy to allow this one`;
  return { ok: false, reason, why: 'address of another account' };
}

/** Google, asked with the copy's own client. */
export class GoogleIdentities implements Identities {
  /** The one address registered with the client. */
  readonly returns: SignInReturns;
  readonly #client: KeptClient;
  readonly #isReadable: boolean;
  readonly #parts: OwnSignInParts;
  readonly #config: Configuration;

  /** Signing in with this client over these parts, Google asked with this `fetch`. */
  constructor(client: KeptClient, parts: OwnSignInParts, fetcher: CustomFetch = ownFetch) {
    const secret = client.secret();
    this.returns = parts.returns;
    this.#client = client;
    this.#isReadable = secret !== null;
    this.#parts = parts;
    this.#config = new Configuration(GOOGLE, client.id, secret ?? undefined);
    this.#config[customFetch] = fetcher;
    enableNonRepudiationChecks(this.#config);
  }

  /** Google alone. */
  ways(): readonly string[] {
    return [WAY];
  }

  /**
   * Google's sign-in page for this client, told the company when only its accounts may sign in; it asks which account,
   * since unasked it answers with the one it knows and no other could sign in.
   */
  startUrl(_way: string, back: string, { challenge, state, nonce }: SignInAsked): string {
    const { audience } = this.#client;
    return buildAuthorizationUrl(this.#config, {
      redirect_uri: back,
      scope: 'openid email profile',
      prompt: 'select_account',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      nonce,
      ...(audience.kind === 'company' ? { hd: audience.domain } : {}),
    }).toString();
  }

  /**
   * A session for whoever Google says came back; the reason when it, a check or the copy refuses them.
   *
   * @remarks
   * The copy's admission is asked last and before anything is kept: it may give an empty copy its first workspace, and
   * an address kept for someone refused would lock out the member whose it is.
   */
  async exchange(answer: SignInAnswer, proof: SignInProof, admission: Admission): Promise<Exchanged> {
    if (!this.#isReadable) return { ok: false, reason: UNREADABLE };
    const asked = await this.#claimed(answer, proof);
    if ('ok' in asked) return asked;
    const person = personOf(asked);
    const refusal = this.#refusal(asked) ?? (await this.#unproven(asked)) ?? (await admission(signedIn(person)));
    return refusal ?? this.#begun(person);
  }

  /** What Google signs about who came back, every check passed; else why not. */
  async #claimed(answer: SignInAnswer, proof: SignInProof): Promise<Claims | NotSignedIn> {
    const came = new URL(answer.back);
    came.searchParams.set('code', answer.code);
    came.searchParams.set('state', answer.state);
    try {
      const tokens = await authorizationCodeGrant(this.#config, came, {
        pkceCodeVerifier: proof.verifier,
        expectedState: proof.state,
        expectedNonce: proof.nonce,
      });
      return CLAIMS.parse(tokens.claims());
    } catch (error: unknown) {
      return refusalOf(error);
    }
  }

  /** Why this account may not sign in with the copy's client; null when it may. */
  #refusal(claims: Claims): NotSignedIn | null {
    const company = this.#closedBy(claims.hd ?? null);
    if (company !== null) return { ok: false, reason: `Only accounts of ${company} may sign in to this copy` };
    if (claims.email_verified) return null;
    return unvouched(claims.email, `Google does not vouch for ${claims.email}; verify it there first`);
  }

  /** Why the address is not proven to be this account's; null when it is known as theirs, or Google answers for it. */
  async #unproven(claims: Claims): Promise<NotSignedIn | null> {
    const known = await this.#parts.sessions.accountWith(claims.email);
    if (known === claims.sub) return null;
    if (known !== null) return anothers(claims.email);
    if (isAnsweredFor(claims)) return null;
    const reason = `Google answers only for Gmail and Google Workspace addresses, so it cannot say that ${claims.email} is yours; sign in with one of those, or ask the owner of this copy to allow this account`;
    return unvouched(claims.email, reason);
  }

  /** The company whose accounts alone may sign in, when an account of this domain (null: of none) is not its; else null. */
  #closedBy(domain: string | null): string | null {
    const { audience } = this.#client;
    return audience.kind === 'company' && audience.domain !== domain ? audience.domain : null;
  }

  /** The person's new session, unless their address became another account's or the client was taken away meanwhile. */
  async #begun(person: SessionPerson): Promise<Exchanged> {
    const { sessions, secrets, moment } = this.#parts;
    const [token, now] = [secrets.secret(), moment.seconds()];
    const session = { person, endsAt: now + KEPT, client: this.#client.id };
    const beginning = await sessions.begin(secrets.digest(token), session, now);
    if (beginning === 'begun') return { ok: true, session: { access: token, refresh: token } };
    return beginning === 'client gone' ? { ok: false, reason: CHANGED } : anothers(person.email);
  }

  /** What the copy looks a token's session up by, now. */
  #asked(token: string): { readonly digest: string; readonly now: number } {
    return { digest: this.#parts.secrets.digest(token), now: this.#parts.moment.seconds() };
  }

  /** The person whose session this is; null when it ended, is due to be renewed, or is of a company not admitted. */
  async person(access: string): Promise<SignedIn | null> {
    const { digest, now } = this.#asked(access);
    const session = await this.#parts.sessions.live(digest, now);
    if (session === null || session.endsAt - now < KEPT - RENEWED_AFTER) return null;
    if (this.#closedBy(session.person.domain) !== null) return null;
    return signedIn(session.person);
  }

  /** The same session, thirty days from now; null when it ended. */
  async renew(refresh: string): Promise<Session | null> {
    const at = this.#asked(refresh);
    const isLive = await this.#parts.sessions.extend(at.digest, at.now + KEPT, at.now);
    return isLive ? { access: refresh, refresh } : null;
  }

  /** End the session: nothing opens with its token again. */
  async end(access: string): Promise<void> {
    await this.#parts.sessions.end(this.#asked(access).digest);
  }
}
