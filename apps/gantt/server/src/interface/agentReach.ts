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
 * workspace's agent key works with the owner's access. A push stream is checked by its principal: `key:` and the key's
 * SHA-256, or `token:` and the access token's digest, so the check reads the key or the token again, never a copy kept
 * from the request. The credential alone says which workspace its agent works in: the one that keeps it, which a
 * grant's person allowed and a key was issued for, whichever workspace is open on the page.
 *
 * @security every call of an agent - it reaches the workspace its credential is of, and no other
 */
import type { AuthInfo } from '@modelcontextprotocol/server';
import { accessOf, ROLE_TEMPLATES, type Access } from '@vikha/domain';
import { viewerOf, type Asker } from '../application/author.ts';
import type { AgentRights, Grant, GrantPerson } from '../domain/access.ts';
import type { Viewer } from '../domain/seen.ts';
import { keyDigest } from './agentKey.ts';
import type { ServedWorkspaces, Services } from './services.ts';

/** What an agent reads and does with: an access, and the person it acts for (none for the owner's). */
export interface Reach {
  readonly access: Access;
  readonly person: GrantPerson | null;
}

/** Whom an agent asks for: its access, known by its person's email (null: the owner's). */
export function askerOf({ access, person }: Reach): Asker {
  return { access, email: person?.email ?? null };
}

/** Whom an agent reads the plan of this workspace for, as the plan is narrowed for them. */
export function viewerIn(services: Services, reach: Reach): Promise<Viewer> {
  return viewerOf(services.workspace, askerOf(reach));
}

/** Where a credential lets its agent in now: the services of a workspace, the reach there and what it may do. */
export interface OpenedWorkspace {
  readonly services: Services;
  readonly reach: Reach;
  readonly rights: AgentRights;
}

/** The owner's reach: the workspace's key, and a grant that names nobody. */
export const OWNERS: Reach = { access: ROLE_TEMPLATES.owner, person: null };

/** The start of a principal that holds a workspace's key. */
const KEY = 'key:';

/** The start of a principal that holds an access token of a grant. */
const TOKEN = 'token:';

/** The principal of a client holding a workspace's key. */
export function keyPrincipal(key: string): string {
  return `${KEY}${keyDigest(key)}`;
}

/** The principal of a client holding the access token of this digest. */
export function tokenPrincipal(digest: string): string {
  return `${TOKEN}${digest}`;
}

/** The principal the route put on the verified credential; null without one. */
export function principalIn(verified: AuthInfo | undefined): string | null {
  const principal = verified?.extra?.['principal'];
  return typeof principal === 'string' ? principal : null;
}

/**
 * The reach of a grant now: its person's access while they are in the workspace; with no person, the owner's on a
 * copy without sign-in and none on one with it.
 */
async function reachOfGrant(services: Services, grant: Pick<Grant, 'person'>): Promise<Reach | null> {
  const { person } = grant;
  if (person === null) return services.signIn === null ? OWNERS : null;
  const member = await services.team.grantedAs(person.email);
  return member?.state === 'active' ? { access: accessOf(member), person } : null;
}

/** The workspace opened with the key of this digest, with the owner's reach; null once the key was replaced. */
async function openedByKey(served: ServedWorkspaces, digest: string): Promise<OpenedWorkspace | null> {
  const services = await served.forCredential('key', digest);
  const isKept = services !== null && (await services.agentKeys.digest()) === digest;
  return isKept ? { services, reach: OWNERS, rights: 'propose' } : null;
}

/** The workspace opened with the access token of this digest; null once it stopped working or its person left. */
async function openedByToken(served: ServedWorkspaces, digest: string): Promise<OpenedWorkspace | null> {
  const services = await served.forCredential('token', digest);
  const verified = services === null ? null : await services.tokens.stillGood(digest);
  if (services === null || verified === null) return null;
  const reach = await reachOfGrant(services, verified.grant);
  return reach === null ? null : { services, reach, rights: verified.grant.rights };
}

/** The workspace this principal's credential opens now; null for a principal that is of no credential. */
async function openedAs(served: ServedWorkspaces, principal: string | null): Promise<OpenedWorkspace | null> {
  if (principal?.startsWith(KEY) === true) return openedByKey(served, principal.slice(KEY.length));
  return principal?.startsWith(TOKEN) === true ? openedByToken(served, principal.slice(TOKEN.length)) : null;
}

/**
 * Every workspace a principal's credential opens now, with the reach there; none once its key was replaced, its token
 * stopped working, its person left or its workspace was deleted.
 */
export async function openedBy(
  served: ServedWorkspaces,
  principal: string | null,
): Promise<readonly OpenedWorkspace[]> {
  const opened = await openedAs(served, principal);
  return opened === null ? [] : [opened];
}
