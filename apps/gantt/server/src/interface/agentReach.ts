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
 * SHA-256, or `token:` and the access token's digest; `token@<a workspace's id>:` when the call came at that
 * workspace's own address, where the agent works in no other (`isWithin`), so the check reads the key or the token
 * again, never a copy kept from the request. The credential alone says which workspaces its agent works in, whichever is open on the page: the
 * one a key was issued for, or each one a person allowed the token's client in, there with that grant's rights and that
 * person's access.
 *
 * @security every call of an agent - it reaches the workspaces its credential is of, and no other
 */
import type { AuthInfo } from '@modelcontextprotocol/server';
import { viewerOf, type Asker } from '../application/author.ts';
import type { AgentRights, Grant, GrantPerson } from '../domain/access.ts';
import type { Rights } from '../domain/rights.ts';
import type { Viewer } from '../domain/seen.ts';
import { keyDigest } from './agentKey.ts';
import type { ServedWorkspaces, Services } from './services.ts';

/** Why a token of a grant whose person is no longer in the workspace is refused. */
const LEFT =
  'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again';

/** Why a credential that works no longer itself is refused: a token past its time or revoked, a key replaced by another. */
const WORN = 'This token or key works no longer: renew the token, or take the key the workspace has now';

/** What an agent reads and does with: the rights, and the person it acts for (none for the owner's). */
export interface Reach {
  readonly rights: Rights;
  readonly person: GrantPerson | null;
}

/** Whom an agent asks for: its rights, known by its person's email (null: the owner's). */
export function askerOf({ rights, person }: Reach): Asker {
  return { rights, email: person?.email ?? null };
}

/** Whom an agent reads the plan of this workspace for, as the plan is narrowed for them. */
export function viewerIn(services: Services, reach: Reach): Promise<Viewer> {
  return viewerOf(services.workspace, askerOf(reach));
}

/**
 * Where a credential lets its agent in now: the services of a workspace, the reach there, what it may do, and the grant
 * that lets it in (null: the workspace's key).
 */
export interface OpenedWorkspace {
  readonly services: Services;
  readonly reach: Reach;
  readonly rights: AgentRights;
  readonly grant: Grant | null;
}

/** The owner's reach in this workspace: the workspace's key, and a grant that names nobody. */
async function ownersReach({ team }: Services): Promise<Reach> {
  return { rights: await team.ownersRights(), person: null };
}

/** The start of a principal that holds a workspace's key. */
const KEY = 'key:';

/** A principal that holds an access token: the workspace whose own address it came at, if it did, and the digest. */
const TOKEN = /^token(?:@([^:]+))?:(.+)/u;

/** The principal of a client holding a workspace's key. */
export function keyPrincipal(key: string): string {
  return `${KEY}${keyDigest(key)}`;
}

/** The principal of a client holding the access token of this digest, at this workspace's own address when it is told. */
export function tokenPrincipal(digest: string, at?: string): string {
  return `token${at === undefined ? '' : `@${at}`}:${digest}`;
}

/** Whether a client of this principal works in this workspace: in any at the copy's own address, else in that one's. */
export function isWithin(principal: string | null, { services }: OpenedWorkspace): boolean {
  const at = principal?.match(TOKEN)?.[1];
  return at === undefined || services.workspace.held()?.id === at;
}

/** The principal the route put on the verified credential; null without one. */
export function principalIn(verified: AuthInfo | undefined): string | null {
  const principal = verified?.extra?.['principal'];
  return typeof principal === 'string' ? principal : null;
}

/**
 * The reach of a grant now: its person's rights while they are in the workspace; with no person, the owner's on a
 * copy without sign-in and none on one with it.
 */
async function reachOfGrant(services: Services, grant: Pick<Grant, 'person'>): Promise<Reach | null> {
  const { person } = grant;
  if (person === null) return services.signIn === null ? ownersReach(services) : null;
  const rights = await services.team.grantedRights(person.email);
  return rights && { rights, person };
}

/** The workspace opened with the key of this digest, with the owner's reach; none once the key was replaced. */
async function openedByKey(served: ServedWorkspaces, digest: string): Promise<readonly OpenedWorkspace[]> {
  const services = await served.forKey(digest);
  const isKept = services !== null && (await services.agentKeys.digest()) === digest;
  return isKept ? [{ services, reach: await ownersReach(services), rights: 'propose', grant: null }] : [];
}

/** The workspace this grant opens; null once its person left it. */
async function openedByGrant(served: ServedWorkspaces, grant: Grant): Promise<OpenedWorkspace | null> {
  const services = await served.of(grant.workspace);
  const reach = services === null ? null : await reachOfGrant(services, grant);
  return services === null || reach === null ? null : { services, reach, rights: grant.rights, grant };
}

/** Every workspace opened with the access token of this digest; none once it stopped working or its people left. */
async function openedByToken(served: ServedWorkspaces, digest: string): Promise<readonly OpenedWorkspace[]> {
  const verified = await served.first().tokens.stillGood(digest);
  const opened = await Promise.all((verified?.grants ?? []).map((grant) => openedByGrant(served, grant)));
  return opened.filter((one) => one !== null);
}

/**
 * Every workspace a principal's credential opens now, with the reach there; none once its key was replaced, its token
 * stopped working, its people left or its workspaces were deleted, and none for a principal that is of no credential.
 */
export async function openedBy(
  served: ServedWorkspaces,
  principal: string | null,
): Promise<readonly OpenedWorkspace[]> {
  if (principal?.startsWith(KEY) === true) return openedByKey(served, principal.slice(KEY.length));
  const digest = principal?.match(TOKEN)?.[2];
  return digest === undefined ? [] : openedByToken(served, digest);
}

/** Why the credential of this principal opens no workspace: it works no longer itself, or those it was let in by left. */
export async function whyOpensNone(served: ServedWorkspaces, principal: string | null): Promise<string> {
  const digest = principal?.match(TOKEN)?.[2];
  if (digest === undefined) return WORN;
  return (await served.first().tokens.stillGood(digest)) === null ? WORN : LEFT;
}
