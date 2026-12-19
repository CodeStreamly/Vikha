// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * On whose behalf an agent acts and with what access: read again on every call and every check of a stream, so a
 * change to the person's rights, their leaving, a revoked grant or an expired token holds at once.
 *
 * @remarks
 * A grant made on the consent page carries the person who allowed it, and its agent reads with that person's access
 * now, as the page narrows it for them (`rights.ts`); one who is no longer in the workspace stops it. A grant that
 * names nobody works with the owner's access on a copy without sign-in, whose one person is its owner; on a copy with
 * sign-in it was made before grants carried a person, so nobody vouches for it and it stops until allowed again. The
 * copy's agent key works with the owner's access. A push stream is checked by its principal: `key:` and the key's SHA-256, or `token:` and the
 * access token's digest, so the check reads the key or the token again, never a copy kept from the request.
 */
import { accessOf, ROLE_TEMPLATES, type Access } from '@vikha/domain';
import type { Grant, GrantPerson } from '../domain/access.ts';
import { keyDigest } from './agentKey.ts';
import type { Services } from './services.ts';

/** What an agent reads and does with: an access, and the person it acts for (none for the owner's). */
export interface Reach {
  readonly access: Access;
  readonly person: GrantPerson | null;
}

/** The owner's reach: the copy's key, and a grant that names nobody. */
export const OWNERS: Reach = { access: ROLE_TEMPLATES.owner, person: null };

/** The start of a principal that holds the copy's key. */
const KEY = 'key:';

/** The start of a principal that holds an access token of a grant. */
const TOKEN = 'token:';

/** The principal of a client holding the copy's key. */
export function keyPrincipal(key: string): string {
  return `${KEY}${keyDigest(key)}`;
}

/** The principal of a client holding the access token of this digest. */
export function tokenPrincipal(digest: string): string {
  return `${TOKEN}${digest}`;
}

/**
 * The reach of a grant now: its person's access while they are in the workspace; with no person, the owner's on a
 * copy without sign-in and none on one with it.
 */
export async function reachOfGrant(services: Services, grant: Pick<Grant, 'person'>): Promise<Reach | null> {
  const { person } = grant;
  if (person === null) return services.signIn === null ? OWNERS : null;
  const member = await services.team.memberOf(person.email);
  return member?.state === 'active' ? { access: accessOf(member), person } : null;
}

/** The reach of a principal now; null once its key was replaced, its token stopped working or its person left. */
export async function reachOfPrincipal(services: Services, principal: string | null): Promise<Reach | null> {
  if (principal?.startsWith(KEY) === true) {
    return (await services.agentKeys.digest()) === principal.slice(KEY.length) ? OWNERS : null;
  }
  if (principal?.startsWith(TOKEN) !== true) return null;
  const verified = await services.tokens.stillGood(principal.slice(TOKEN.length));
  return verified === null ? null : reachOfGrant(services, verified.grant);
}
