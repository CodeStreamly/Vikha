// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A client's tokens: a one-time code exchanged with its PKCE verifier, a refresh token turned into new ones, and an
 * access token checked when it calls.
 *
 * @remarks
 * A code works once and a refresh token works once (OAuth 2.1 §4.3.1, rotation for a public client): one presented a
 * second time revokes the whole grant, since only a thief or a broken client sends it again.
 */
import {
  ACCESS_SECONDS,
  AccessRefused,
  isVerifier,
  REFRESH_SECONDS,
  scopeOf,
  type Grant,
  type IssuedToken,
  type KeptCode,
} from '../domain/access.ts';
import { isOurResource, type AccessParts, type Sent } from './access.ts';

/** What a client sends to the token endpoint. */
export type TokenAsk = Sent<'clientId' | 'code' | 'redirectUri' | 'verifier' | 'refreshToken' | 'resource'>;

/** The tokens handed to a client: the access token and how long it works, the refresh token, the scope. */
export interface Tokens {
  readonly access: string;
  readonly refresh: string;
  readonly expiresIn: number;
  readonly scope: string;
}

/** An access token found good: its grant, when it stops working, and its digest, by which it is checked again. */
export interface Verified {
  readonly grant: Grant;
  readonly expiresAt: number;
  readonly digest: string;
}

/** Why a refresh token no one issued, an access token, or another client's token is refused. */
const UNKNOWN_REFRESH = 'The refresh token is unknown';

/** Why a code sent a second time is refused. */
const USED_CODE = 'The code was used already';

/** Why a refresh token sent a second time, or revoked, is refused. */
const USED_REFRESH = 'The refresh token was used or revoked';

/** The refusal of a code or a refresh token that does not hold. */
function badGrant(description: string): AccessRefused {
  return new AccessRefused('invalid_grant', description);
}

/** Refuse a request that names another resource than the grant's. */
function mustBeOurs(ask: TokenAsk, resource: string): void {
  if (!isOurResource(ask.resource, resource)) throw new AccessRefused('invalid_target', 'Another resource');
}

/** What a code is checked against: the challenge of the verifier sent, and now. */
interface Seen {
  readonly challenge: (verifier: string) => string;
  readonly now: number;
}

/** Why the code may not be exchanged by this request; null when it may. */
function codeProblem(code: KeptCode, ask: TokenAsk, seen: Seen): string | null {
  if (code.client !== ask.clientId) return 'The code is unknown';
  if (code.expiresAt <= seen.now) return 'The code has expired';
  if (code.redirectUri !== ask.redirectUri) return 'The redirect URI is not the one the code was issued for';
  const { verifier } = ask;
  if (verifier === undefined || !isVerifier(verifier) || seen.challenge(verifier) !== code.challenge) {
    return 'The PKCE verifier does not match';
  }
  return null;
}

/** Exchanging codes and refresh tokens for tokens, and checking an access token. */
export class TokenService {
  readonly #parts: AccessParts;

  /** Over this store, these secrets and this clock. */
  constructor(parts: AccessParts) {
    this.#parts = parts;
  }

  /** New tokens for the grant: handed out, and kept as their digests. */
  #mint(grant: Grant): [Tokens, IssuedToken[]] {
    const { secrets, moment } = this.#parts;
    const [access, refresh, now] = [secrets.secret(), secrets.secret(), moment.seconds()];
    const kept: IssuedToken[] = [
      { digest: secrets.digest(access), grant: grant.id, kind: 'access', expiresAt: now + ACCESS_SECONDS },
      { digest: secrets.digest(refresh), grant: grant.id, kind: 'refresh', expiresAt: now + REFRESH_SECONDS },
    ];
    return [{ access, refresh, expiresIn: ACCESS_SECONDS, scope: scopeOf(grant.rights) }, kept];
  }

  /** The registered client that sends the request. */
  async #client(ask: TokenAsk): Promise<void> {
    const client = ask.clientId === undefined ? null : await this.#parts.store.client(ask.clientId);
    if (client === null) throw new AccessRefused('invalid_client', 'This client is not registered with the copy');
  }

  /** Revoke the grant, if there is one, and refuse: a code or a refresh token sent a second time. */
  async #usedAgain(grant: string | null, what: string): Promise<never> {
    if (grant !== null) await this.#parts.store.revokeGrant(grant);
    throw badGrant(what);
  }

  /** The sending client checked, then what is kept under the digest of the secret sent, with it; null for nothing. */
  async #lookUp<T>(
    ask: TokenAsk,
    secret: string | undefined,
    read: (digest: string) => Promise<T | null>,
  ): Promise<[string, T] | null> {
    await this.#client(ask);
    if (secret === undefined) return null;
    const digest = this.#parts.secrets.digest(secret);
    const found = await read(digest);
    return found === null ? null : [digest, found];
  }

  /** New tokens of the grant, kept by `keep`; when it keeps nothing, the code or refresh token was used: `used`. */
  async #handOut(
    grant: Grant,
    keep: (kept: IssuedToken[]) => Promise<boolean>,
    used: () => Promise<never>,
  ): Promise<Tokens> {
    const [tokens, kept] = this.#mint(grant);
    return (await keep(kept)) ? tokens : used();
  }

  /** The code the request may exchange, with its digest; a code sent a second time revokes its grant. */
  async #usableCode(ask: TokenAsk): Promise<[string, KeptCode]> {
    const { store, secrets, moment } = this.#parts;
    const found = await this.#lookUp(ask, ask.code, async (key) => store.code(key));
    if (found === null) throw badGrant('The code is unknown');
    const [digest, code] = found;
    if (code.grant !== null) return this.#usedAgain(code.grant, USED_CODE);
    const problem = codeProblem(code, ask, {
      challenge: (verifier) => secrets.challenge(verifier),
      now: moment.seconds(),
    });
    if (problem !== null) throw badGrant(problem);
    mustBeOurs(ask, code.resource);
    return [digest, code];
  }

  /**
   * Exchange a one-time code and its PKCE verifier for the grant's first tokens.
   *
   * @throws AccessRefused `invalid_client`, `invalid_grant` (unknown, expired, used, another redirect URI or a
   * verifier that does not match) or `invalid_target`.
   */
  async exchange(ask: TokenAsk): Promise<Tokens> {
    const [digest, code] = await this.#usableCode(ask);
    const { store, secrets } = this.#parts;
    const { client, rights, resource, person } = code;
    const grant = { id: secrets.id(), client, rights, resource, connectedAt: this.#parts.moment.seconds(), person };
    return this.#handOut(
      grant,
      async (kept) => store.redeem(digest, grant, kept),
      async () => this.#usedAgain((await store.code(digest))?.grant ?? null, USED_CODE),
    );
  }

  /**
   * Turn a refresh token into new tokens of its grant; the one sent stops working.
   *
   * @throws AccessRefused `invalid_client`, `invalid_grant` (unknown, expired, revoked or used) or `invalid_target`.
   */
  async refresh(ask: TokenAsk): Promise<Tokens> {
    const { store, moment } = this.#parts;
    const found = await this.#lookUp(ask, ask.refreshToken, async (key) => store.token(key));
    if (found === null) throw badGrant(UNKNOWN_REFRESH);
    const [digest, kept] = found;
    if (kept.kind !== 'refresh' || kept.grant.client !== ask.clientId) throw badGrant(UNKNOWN_REFRESH);
    if (kept.isRevoked) return this.#usedAgain(kept.grant.id, USED_REFRESH);
    if (kept.expiresAt <= moment.seconds()) throw badGrant('The refresh token has expired');
    mustBeOurs(ask, kept.grant.resource);
    return this.#handOut(
      kept.grant,
      async (issued) => store.rotate(digest, issued),
      async () => this.#usedAgain(kept.grant.id, USED_REFRESH),
    );
  }

  /** The grant of an access token that works for this resource now, noted as used now; null for any other token. */
  async verify(token: string, resource: string): Promise<Verified | null> {
    const verified = await this.stillGood(this.#parts.secrets.digest(token));
    if (verified === null || !isOurResource(verified.grant.resource, resource)) return null;
    await this.#parts.store.used(verified.grant.id, this.#parts.moment.seconds());
    return verified;
  }

  /**
   * The grant of the access token with this digest while it still works; null once it does not.
   *
   * @remarks
   * Works means not revoked, its grant not revoked, and not expired. A long call (a push stream) asks it again and
   * again.
   */
  async stillGood(digest: string): Promise<Verified | null> {
    const kept = await this.#parts.store.token(digest);
    const isGood = kept?.kind === 'access' && !kept.isRevoked && kept.expiresAt > this.#parts.moment.seconds();
    return isGood ? { grant: kept.grant, expiresAt: kept.expiresAt, digest } : null;
  }
}
