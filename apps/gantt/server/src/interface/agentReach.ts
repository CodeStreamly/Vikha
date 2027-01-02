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
import {
  holdingStill,
  NoLongerInError,
  viewerOf,
  type GroundAtHand,
  type HeldStill,
  type Saver,
  type SavingAsker,
} from '../application/author.ts';
import type { AskedThrough } from '../application/fileLinkPorts.ts';
import type { AgentRights, Grant, GrantPerson } from '../domain/access.ts';
import type { Rights } from '../domain/rights.ts';
import type { Viewer } from '../domain/seen.ts';
import { keyDigest } from './agentKey.ts';
import { rightsOfNobody } from './rights.ts';
import type { ServedWorkspaces, Services } from './services.ts';

/** Why a token of a grant whose person is no longer in the workspace is refused. */
const LEFT =
  'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again';

/** Why a credential that works no longer itself is refused: a token past its time or revoked, a key replaced by another. */
const WORN = 'This token or key works no longer: renew the token, or take the key the workspace has now';

/** What a client allowed to read only is told when it calls a tool that records. */
export const READ_ONLY =
  'This client may only read: the person who connected it can let it record changes in Settings → Connections';

/** What an agent reads and saves with: the rights, and the person it acts for (none for the owner's). */
export interface Reach extends Saver {
  readonly person: GrantPerson | null;
}

/** Whom an agent asks for: its rights, known by its person's email (null: the owner's). */
export function askerOf({ rights, heldStill, person }: Reach): SavingAsker {
  return { rights, heldStill, email: person?.email ?? null };
}

/** Whom an agent reads the plan of this workspace for, as the plan is narrowed for them. */
export function viewerIn(services: Services, reach: Reach): Promise<Viewer> {
  return viewerOf(services.workspace, askerOf(reach));
}

/**
 * Where a credential lets its agent in now: the services of a workspace, the reach there, what it may do, the grant
 * that lets it in (null: the workspace's key), and what the credential is known by later, without the token it came with.
 */
export interface OpenedWorkspace {
  readonly services: Services;
  readonly reach: Reach;
  readonly rights: AgentRights;
  readonly grant: Grant | null;
  readonly through: AskedThrough;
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

/** Whether the workspace's key is still the one of this digest. */
async function isKeyKept({ agentKeys }: Services, digest: string): Promise<boolean> {
  return (await agentKeys.digest()) === digest;
}

/** The workspace opened with the key of this digest, with the owner's reach; none once the key was replaced. */
async function openedByKey(served: ServedWorkspaces, digest: string): Promise<readonly OpenedWorkspace[]> {
  const services = await served.forKey(digest);
  if (services === null || !(await isKeyKept(services, digest))) return [];
  const heldStill: HeldStill = async () => {
    if (!(await isKeyKept(services, digest))) throw new NoLongerInError(WORN);
  };
  const reach = { rights: await services.team.ownersRights(), heldStill, person: null };
  return [{ services, reach, rights: 'propose', grant: null, through: { grant: null, key: digest } }];
}

/**
 * The rights a grant of this person works with now: theirs while they are in the workspace; with no person, the owner's
 * on a copy without sign-in and none on one with it.
 */
async function rightsOfGrant(
  services: Services,
  { person }: Pick<Grant, 'person'>,
  ground?: GroundAtHand,
): Promise<Rights | null> {
  if (person !== null) return services.team.rightsNow(person.email, ground, 'grantedAs');
  return rightsOfNobody(services);
}

/** Why the access token of this digest lets its client save by this grant no more; null while it does. */
async function refusedBy(served: ServedWorkspaces, digest: string, grant: Grant): Promise<string | null> {
  const verified = await served.first().tokens.stillGood(digest);
  if (verified === null) return WORN;
  const now = verified.grants.find(({ id }) => id === grant.id);
  if (now === undefined) return LEFT;
  return now.rights === grant.rights ? null : READ_ONLY;
}

/** What is open by a grant before the client's own right is read: the workspace, and the rights of who let it in. */
interface Place {
  readonly services: Services;
  readonly rights: Rights;
}

/** The place a grant gives, as its person stands there; null once they left it or the workspace is gone. */
async function placeOf(served: ServedWorkspaces, grant: Grant): Promise<Place | null> {
  const services = await served.of(grant.workspace);
  const rights = services === null ? null : await rightsOfGrant(services, grant);
  return services === null || rights === null ? null : { services, rights };
}

/** The workspace this grant of the access token opens, its person standing there so. */
function openedByGrant(
  served: ServedWorkspaces,
  digest: string,
  { grant, place: { services, rights } }: { readonly grant: Grant; readonly place: Place },
): OpenedWorkspace {
  const placeHeld = holdingStill(rights, LEFT, (ground) => rightsOfGrant(services, grant, ground));
  const heldStill: HeldStill = async (ground) => {
    const refused = await refusedBy(served, digest, grant);
    if (refused !== null) throw new NoLongerInError(refused);
    await placeHeld(ground);
  };
  const through = { grant: grant.id, key: null };
  return { services, reach: { rights, heldStill, person: grant.person }, rights: grant.rights, grant, through };
}

/**
 * Every workspace opened with the access token of this digest; none once it stopped working or its people left.
 *
 * @remarks
 * What a person may do can wait for the plan, for as long as a tracker is read. So the grants are read again once all
 * have come, and a client let go meanwhile, or lowered to reading, is that already in this call.
 */
async function openedByToken(served: ServedWorkspaces, digest: string): Promise<readonly OpenedWorkspace[]> {
  const { tokens } = served.first();
  const asked = (await tokens.stillGood(digest))?.grants ?? [];
  const places = await Promise.all(asked.map(async (grant) => ({ id: grant.id, place: await placeOf(served, grant) })));
  const now = (await tokens.stillGood(digest))?.grants ?? [];
  return now.flatMap((grant) => {
    const place = places.find(({ id }) => id === grant.id)?.place;
    return place ? [openedByGrant(served, digest, { grant, place })] : [];
  });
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

/** Where a client or a key is let in, whoever it reads for, and with what: with no token at hand it saves nothing. */
export interface StandingIn extends Pick<OpenedWorkspace, 'services' | 'rights'> {
  readonly reach: Pick<Reach, 'rights' | 'person'>;
}

/** The grant of this id as it is now; null once its client was disconnected, and for none. */
async function liveGrant(served: ServedWorkspaces, id: string | null): Promise<Grant | null> {
  const live = await served.first().connections.beside([id].filter((one) => one !== null));
  return live.find((grant) => grant.id === id) ?? null;
}

/**
 * Where what asked through this grant or key is let in now; null once the client was disconnected, its person left or
 * the key was replaced.
 *
 * @remarks
 * The hour of an access token may end before a link asked for with it does; the client is let in still. The person's
 * rights may wait for a pull, so the grant is read again after them.
 */
export async function openedThrough(served: ServedWorkspaces, asked: AskedThrough): Promise<StandingIn | null> {
  if (asked.key !== null) return (await openedByKey(served, asked.key))[0] ?? null;
  const before = await liveGrant(served, asked.grant);
  const services = before === null ? null : await served.of(before.workspace);
  if (before === null || services === null) return null;
  const rights = await rightsOfGrant(services, before);
  const grant = await liveGrant(served, before.id);
  if (rights === null || grant === null) return null;
  return { services, rights: grant.rights, reach: { rights, person: grant.person } };
}

/** Why the credential of this principal opens no workspace: it works no longer itself, or those it was let in by left. */
export async function whyOpensNone(served: ServedWorkspaces, principal: string | null): Promise<string> {
  const digest = principal?.match(TOKEN)?.[2];
  if (digest === undefined) return WORN;
  return (await served.first().tokens.stillGood(digest)) === null ? WORN : LEFT;
}
