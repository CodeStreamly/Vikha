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
import { z } from 'zod';
import type { Identities, Moment, Secrets, SignInSessions } from '../../application/ports.ts';
import type {
  CopyClient,
  Exchanged,
  NotSignedIn,
  Session,
  SessionPerson,
  SignedIn,
  SignInAnswer,
  SignInAsked,
  SignInProof,
} from '../../application/signInPorts.ts';
import { KEPT } from '../../common/kept.ts';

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

/** The library's codes for an answer that failed a check, as against one that never came. */
const UNPROVEN: readonly (string | undefined)[] = [
  'OAUTH_INVALID_RESPONSE',
  'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
  'OAUTH_JWT_TIMESTAMP_CHECK_FAILED',
  'OAUTH_KEY_SELECTION_FAILED',
];

/** What Google signs about the person. */
const CLAIMS = z.object({
  sub: z.string().min(1),
  email: z.string().min(1),
  email_verified: z.boolean().default(false),
  name: z.string().optional(),
  picture: z.string().optional(),
  hd: z.string().optional(),
});

/** What the adapter works with: the copy's sessions, its secrets and its clock. */
interface OwnSignInParts {
  readonly sessions: SignInSessions;
  readonly secrets: Secrets;
  readonly moment: Moment;
}

/** The runtime's own `fetch`, as the library calls it. */
const ownFetch: CustomFetch = (url, options) => fetch(url, { ...options, body: options.body ?? null });

/** The person in Vikha's words. */
function personOf(claims: z.infer<typeof CLAIMS>): SessionPerson {
  return {
    id: claims.sub,
    email: claims.email,
    name: claims.name ?? claims.email,
    picture: claims.picture ?? null,
    domain: claims.hd ?? null,
  };
}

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

/** Google, asked with the copy's own client. */
export class GoogleIdentities implements Identities {
  readonly #client: CopyClient;
  readonly #parts: OwnSignInParts;
  readonly #config: Configuration;

  /** Signing in with this client over these parts, Google asked with this `fetch`. */
  constructor(client: CopyClient, parts: OwnSignInParts, fetcher: CustomFetch = ownFetch) {
    this.#client = client;
    this.#parts = parts;
    this.#config = new Configuration(GOOGLE, client.id, client.secret());
    this.#config[customFetch] = fetcher;
    enableNonRepudiationChecks(this.#config);
  }

  /** Google alone. */
  ways(): readonly string[] {
    return [WAY];
  }

  /** Google's sign-in page for this client, told the company when only its accounts may sign in. */
  startUrl(_way: string, back: string, { challenge, state, nonce }: SignInAsked): string {
    const { audience } = this.#client;
    return buildAuthorizationUrl(this.#config, {
      redirect_uri: back,
      scope: 'openid email profile',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      nonce,
      ...(audience.kind === 'company' ? { hd: audience.domain } : {}),
    }).toString();
  }

  /** A session for whoever Google says came back; the reason when it, a check or the copy refuses them. */
  async exchange(answer: SignInAnswer, proof: SignInProof): Promise<Exchanged> {
    const asked = await this.#claimed(answer, proof);
    if ('ok' in asked) return asked;
    const refusal = this.#refusal(asked);
    return refusal === null ? this.#begun(personOf(asked)) : { ok: false, reason: refusal };
  }

  /** What Google signs about who came back, every check passed; else why not. */
  async #claimed(answer: SignInAnswer, proof: SignInProof): Promise<z.infer<typeof CLAIMS> | NotSignedIn> {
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
  #refusal(claims: z.infer<typeof CLAIMS>): string | null {
    const company = this.#closedBy(claims.hd ?? null);
    if (company !== null) return `Only accounts of ${company} may sign in to this copy`;
    return claims.email_verified ? null : `Google does not vouch for ${claims.email}; verify it there first`;
  }

  /** The company whose accounts alone may sign in, when an account of this domain (null: of none) is not its; else null. */
  #closedBy(domain: string | null): string | null {
    const { audience } = this.#client;
    return audience.kind === 'company' && audience.domain !== domain ? audience.domain : null;
  }

  /** The person's new session, unless their address is another account's. */
  async #begun(person: SessionPerson): Promise<Exchanged> {
    const { sessions, secrets, moment } = this.#parts;
    const [token, now] = [secrets.secret(), moment.seconds()];
    if (await sessions.begin(secrets.digest(token), { person, endsAt: now + KEPT }, now))
      return { ok: true, session: { access: token, refresh: token } };
    const reason = `${person.email} is known here as another Google account; ask the owner of this copy to allow this one`;
    return { ok: false, reason, why: 'address of another account' };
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
    return { ...session.person, emailVerified: true, ways: [WAY] };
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
