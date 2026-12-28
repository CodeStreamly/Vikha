// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A client's tokens: a one-time code exchanged with its PKCE verifier, a refresh token turned into new ones, and an
 * access token checked when it calls.
 *
 * @remarks
 * A code and a token are of a connection, which may work in several workspaces, each by a grant of its own: a token
 * works while one of its grants does, and carries the widest rights of them. A code works once, and so does a refresh
 * token (OAuth 2.1 §4.3.1, rotation for a public client), but a client may ask again with it for a few seconds
 * (`RENEWED_AGAIN_SECONDS`), and later as long as nothing issued for it was used: the answer never came. One presented
 * after that ends the whole connection.
 */
import {
  ACCESS_SECONDS,
  AccessRefused,
  isVerifier,
  REFRESH_SECONDS,
  scopeOf,
  widest,
  type AgentRights,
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

/**
 * An access token found good: its client, each grant it works for with the widest rights of them, when it stops
 * working, whether it called before, and its digest, by which it is checked again.
 */
export interface Verified {
  readonly client: string;
  readonly resource: string;
  readonly rights: AgentRights;
  readonly grants: readonly Grant[];
  readonly expiresAt: number;
  readonly isUsed: boolean;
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

/** Refuse a request that names another resource than the connection's. */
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

  /** The registered client that sends the request. */
  async #client(ask: TokenAsk): Promise<void> {
    const client = ask.clientId === undefined ? null : await this.#parts.whole.client(ask.clientId);
    if (client === null) throw new AccessRefused('invalid_client', 'This client is not registered with the copy');
  }

  /** End the connection and refuse: a code or a refresh token sent a second time. */
  async #usedAgain(connection: string, what: string): Promise<never> {
    await this.#parts.whole.end(connection);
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

  /** New tokens, kept as their digests by `keep` for the rights it answers; null when it keeps nothing. */
  async #handOut(keep: (kept: IssuedToken[]) => Promise<readonly AgentRights[]>): Promise<Tokens | null> {
    const { secrets, moment } = this.#parts;
    const [access, refresh, now] = [secrets.secret(), secrets.secret(), moment.seconds()];
    const rights = await keep([
      { digest: secrets.digest(access), kind: 'access', expiresAt: now + ACCESS_SECONDS },
      { digest: secrets.digest(refresh), kind: 'refresh', expiresAt: now + REFRESH_SECONDS },
    ]);
    if (rights.length === 0) return null;
    return { access, refresh, expiresIn: ACCESS_SECONDS, scope: scopeOf(widest(rights)) };
  }

  /** The code the request may exchange, with its digest; a code sent a second time ends its connection. */
  async #usableCode(ask: TokenAsk): Promise<[string, KeptCode]> {
    const { whole, secrets, moment } = this.#parts;
    const found = await this.#lookUp(ask, ask.code, async (key) => whole.code(key));
    if (found === null) throw badGrant('The code is unknown');
    const [digest, code] = found;
    if (code.isUsed) return this.#usedAgain(code.connection, USED_CODE);
    const problem = codeProblem(code, ask, {
      challenge: (verifier) => secrets.challenge(verifier),
      now: moment.seconds(),
    });
    if (problem !== null) throw badGrant(problem);
    mustBeOurs(ask, code.resource);
    return [digest, code];
  }

  /**
   * Exchange a one-time code and its PKCE verifier for the first tokens of its connection.
   *
   * @throws AccessRefused `invalid_client`, `invalid_grant` (unknown, expired, used, another redirect URI or a
   * verifier that does not match) or `invalid_target`.
   */
  async exchange(ask: TokenAsk): Promise<Tokens> {
    const [digest, code] = await this.#usableCode(ask);
    const { whole, moment } = this.#parts;
    const tokens = await this.#handOut((kept) => whole.redeem(digest, moment.seconds(), kept));
    return tokens ?? this.#usedAgain(code.connection, USED_CODE);
  }

  /**
   * Turn a refresh token into new tokens of its connection; the one sent stops working once they are used.
   *
   * @throws AccessRefused `invalid_client`, `invalid_grant` (unknown, expired, revoked or used) or `invalid_target`.
   */
  async refresh(ask: TokenAsk): Promise<Tokens> {
    const { whole, moment } = this.#parts;
    const found = await this.#lookUp(ask, ask.refreshToken, async (key) => whole.token(key, moment.seconds()));
    if (found === null) throw badGrant(UNKNOWN_REFRESH);
    const [digest, kept] = found;
    if (kept.kind !== 'refresh' || kept.client !== ask.clientId) throw badGrant(UNKNOWN_REFRESH);
    if (kept.grants.length === 0) return this.#usedAgain(kept.connection, USED_REFRESH);
    if (kept.expiresAt <= moment.seconds()) throw badGrant('The refresh token has expired');
    mustBeOurs(ask, kept.resource);
    const tokens = await this.#handOut((issued) => whole.rotate(digest, issued, moment.seconds()));
    return tokens ?? this.#usedAgain(kept.connection, USED_REFRESH);
  }

  /** What an access token its client calls with for this resource now opens; null for any other token. */
  async verify(token: string, resource: string): Promise<Verified | null> {
    const verified = await this.stillGood(this.#parts.secrets.digest(token));
    if (verified === null || !isOurResource(verified.resource, resource)) return null;
    if (!verified.isUsed) await this.#parts.whole.arrived(verified.digest, this.#parts.moment.seconds());
    return verified;
  }

  /** The client called now in the workspace of this grant, which Settings there shows. */
  async called(grant: Pick<Grant, 'id' | 'workspace'>): Promise<void> {
    await this.#parts.whole.used(grant, this.#parts.moment.seconds());
  }

  /**
   * What the access token with this digest opens while it still works; null once it does not.
   *
   * @remarks
   * Works means not revoked, a grant of it not revoked, and not expired. A long call (a push stream) asks it again and
   * again.
   */
  async stillGood(digest: string): Promise<Verified | null> {
    const kept = await this.#parts.whole.token(digest, this.#parts.moment.seconds());
    if (kept?.kind !== 'access' || kept.expiresAt <= this.#parts.moment.seconds()) return null;
    const { client, resource, grants, expiresAt, isUsed } = kept;
    if (grants.length === 0) return null;
    return { client, resource, rights: widest(grants.map(({ rights }) => rights)), grants, expiresAt, isUsed, digest };
  }
}
