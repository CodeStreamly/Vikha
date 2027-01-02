// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's entry: MCP over stateless Streamable HTTP at `/mcp`, behind a workspace's agent key or a token the copy's
 * own authorization server issued.
 *
 * @remarks
 * Each request gets a fresh server from {@link agentServer} (MCP 2026-07-28, and the 2025 revision served the same
 * stateless way), answered as one JSON body or, when the exchange needs it, an event stream. The SDK's bearer check
 * (`verifyBearerToken`) runs the copy's verifier and answers a refusal as MCP authorization says: 401 with a Bearer
 * challenge naming the protected-resource metadata, so a client finds the copy's sign-in by itself, and no tool runs.
 * Any token that works is let in while the person who allowed its grant is in the workspace; the tools then follow that
 * grant's rights and that person's access now ({@link agentServer}, `agentReach.ts`): a client allowed to read only is refused
 * every tool that records; one allowed by a person without the money right reads no money. The key stays the owner's.
 *
 * Every call is served from a workspace its credential is of (`agentReach.ts`): one of those a person allowed the client
 * in, which the call names when there are several (`agentPlaces.ts`), or the one the key was issued for. The workspace
 * open on the page changes nothing. At a workspace's own address (`places.ts`) the client works in that one alone, and
 * a credential that is not of it is refused; a deleted workspace takes its part of each credential with it. The scopes
 * told are the widest of the client's rights; what it may do in each workspace is that grant's own.
 *
 * @security every call of an agent - it reaches the workspaces its credential is of, as their people may there now
 */
import {
  bearerAuthChallengeResponse,
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  OAuthError,
  OAuthErrorCode,
  verifyBearerToken,
  type AuthInfo,
  type OAuthTokenVerifier,
  type ServerExtension,
} from '@modelcontextprotocol/server';
import type { Hono } from 'hono';
import { NoLongerInError } from '../application/author.ts';
import type { TokenService } from '../application/tokens.ts';
import { scopeOf, type AgentRights } from '../domain/access.ts';
import { planEventsExtension } from './agentEvents.ts';
import { hasAgentKey, keyDigest } from './agentKey.ts';
import type { Caller } from './agentAnswers.ts';
import type { AgentPlace, AgentPlaces } from './agentPlaces.ts';
import {
  keyPrincipal,
  openedBy,
  principalIn,
  tokenPrincipal,
  whyOpensNone,
  type OpenedWorkspace,
} from './agentReach.ts';
import { ownershipOf } from './agentOwnership.ts';
import { agentServer } from './agentTools.ts';
import type { Bound, Ctx } from './answering.ts';
import { isLocalCopy } from './hosts.ts';
import { resourceOf } from './oauth.ts';
import { isOfAnother } from './places.ts';
import type { ServedWorkspaces } from './services.ts';

/** The client a workspace's key stands for. */
const KEY_CLIENT = 'agent-key';

/** The scopes of a grant of these rights, as the SDK lists them. */
function scopesOf(rights: AgentRights): string[] {
  return scopeOf(rights).split(' ');
}

/** Why a call without a credential that works is refused. */
const WHY =
  "An agent connects through the copy's sign-in, or with the workspace's key, which its owner issues in Settings";

/** Why a credential of one workspace is refused at the address of another. */
const ANOTHER = "This credential is of another workspace: use that one's address, or the copy's own";

/** The holder of the workspace's agent key: the owner's, which never expires (a new key replaces it). */
function keyHolder(token: string, resource: URL): AuthInfo {
  const extra = { principal: keyPrincipal(token) };
  const expiresAt = Number.MAX_SAFE_INTEGER;
  return { token, clientId: KEY_CLIENT, scopes: scopesOf('propose'), expiresAt, resource, extra };
}

/**
 * Whoever holds the token, a workspace's agent key or an access token of a grant.
 *
 * @remarks
 * The principal rides in `extra`: the route finds the workspace and the reach by it, and the plan's events key a
 * subscription by it and check it with again.
 */
function verifierFor(c: Ctx, served: ServedWorkspaces, resource: URL): OAuthTokenVerifier {
  return {
    verifyAccessToken: async (token: string): Promise<AuthInfo> => {
      const tokens: TokenService = served.first().tokens;
      const keyed = await served.forKey(keyDigest(token));
      if (keyed !== null && (await hasAgentKey(`Bearer ${token}`, keyed.agentKeys))) return keyHolder(token, resource);
      const verified = await tokens.verify(token, resource.href);
      if (verified === null) throw new OAuthError(OAuthErrorCode.InvalidToken, WHY);
      const { client, rights, expiresAt } = verified;
      const extra = { principal: tokenPrincipal(verified.digest, c.get('at')?.id) };
      return { token, clientId: client, scopes: scopesOf(rights), expiresAt, resource, extra };
    },
  };
}

/** Where the credential's agent works at this address: one place at least, the call noted when it is the only one. */
async function placesOf(c: Ctx, served: ServedWorkspaces, verified: AuthInfo): Promise<AgentPlaces> {
  const principal = principalIn(verified);
  const opened = await openedBy(served, principal);
  if (opened.length === 0) throw new OAuthError(OAuthErrorCode.InvalidToken, await whyOpensNone(served, principal));
  const [first, ...others] = opened.filter(({ services }) => !isOfAnother(c, services.workspace.held()?.id));
  if (first === undefined) throw new OAuthError(OAuthErrorCode.InvalidToken, ANOTHER);
  const placed = (one: OpenedWorkspace): AgentPlace => placeOf(c, served, [verified, one]);
  const only = placed(first);
  if (others.length === 0) await only.noteUse();
  return [only, ...others.map(placed)];
}

/** The SDK's challenge that answers this refusal, with the request's id on it. */
function challenged(c: Ctx, refusal: OAuthError): Response {
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(resourceOf(c));
  const answer = bearerAuthChallengeResponse(refusal, { resourceMetadataUrl });
  answer.headers.set('Cache-Control', 'no-store');
  answer.headers.set('X-Request-Id', c.get('requestId'));
  return answer;
}

/**
 * The verified credential the call came with.
 *
 * @throws OAuthError when it is none, or works no more.
 */
async function verifiedOf(c: Ctx, served: ServedWorkspaces): Promise<AuthInfo> {
  const resource = resourceOf(c);
  const header = c.req.header('Authorization');
  if (header !== undefined && !/^Bearer \S+$/u.test(header)) throw new OAuthError(OAuthErrorCode.InvalidToken, WHY);
  await served.first().workspace.heldAsKept();
  return verifyBearerToken(header ?? null, {
    verifier: verifierFor(c, served, resource),
    expectedResource: resource,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource),
  });
}

/**
 * Whether what the whole copy shares, its updates, is reached from this workspace: on the copy's own machine from any,
 * on a server from its first alone, as over HTTP (`requestWorkspace.ts`).
 */
function isCopyReachedFrom(c: Ctx, served: ServedWorkspaces, { services }: OpenedWorkspace): boolean {
  if (isLocalCopy(c)) return true;
  return services.workspace.held()?.id === served.first().workspace.held()?.id;
}

/**
 * A workspace opened to the credential, and who calls there: their rights, whether they hold the workspace's own key (which only its owner can issue), whether what the
 * whole copy shares is reached from their workspace, whether their person is the copy's owner, the entry reached,
 * and the access and person they act with.
 *
 * @remarks
 * A key carries no person, so on a server its holder is never the copy's owner.
 */
function placeOf(c: Ctx, served: ServedWorkspaces, [authInfo, opened]: [AuthInfo, OpenedWorkspace]): AgentPlace {
  const { services, reach, rights, grant, through } = opened;
  const noteUse = async (): Promise<void> => {
    const tokens: TokenService = services.tokens;
    if (grant !== null) await tokens.called(grant);
  };
  const caller: Caller = {
    mayPropose: rights === 'propose',
    isOwner: authInfo.clientId === KEY_CLIENT,
    canReachCopy: isCopyReachedFrom(c, served, opened),
    ...ownershipOf(c, served.first(), opened),
    through,
    entry: resourceOf(c),
    again: callingAgain(c, served, [authInfo, opened]),
    ...reach,
  };
  return { services, caller, noteUse };
}

/** The way to ask who calls in this workspace once a wait is over: the caller its credential makes there then. */
function callingAgain(c: Ctx, served: ServedWorkspaces, [authInfo, was]: [AuthInfo, OpenedWorkspace]): Caller['again'] {
  const id = was.services.workspace.held()?.id;
  return async () => {
    const principal = principalIn(authInfo);
    const opened = await openedBy(served, principal);
    const still = opened.find(({ services }) => services.workspace.held()?.id === id);
    if (still === undefined) throw new NoLongerInError(await whyOpensNone(served, principal));
    return placeOf(c, served, [authInfo, still]).caller;
  };
}

/** What the copy serves its agents with: its workspaces, the plan's events, and where an error is told. */
interface Serving {
  readonly served: ServedWorkspaces;
  readonly events: ServerExtension;
  readonly onerror: (error: Error) => void;
}

/**
 * The answer to the call of whoever holds this credential.
 *
 * @security a call that takes its time - the SDK makes the server once the whole call has come, and only then is it
 *   asked where the credential works and with whose rights
 * @knownIssue defect - a stream an agent keeps open is never ended here, so a host that bounds a request cuts it (VH-987)
 *
 * @throws OAuthError when it works nowhere, and what asking fails with: neither is a failure of the SDK's.
 */
async function answeredTo(c: Ctx, { served, events, onerror }: Serving, authInfo: AuthInfo): Promise<Response> {
  const asking: { places?: Promise<AgentPlaces>; failure?: unknown } = {};
  const placed = async (): Promise<AgentPlaces> => {
    asking.places = placesOf(c, served, authInfo);
    try {
      return await asking.places;
    } catch (error: unknown) {
      asking.failure = error;
      throw error;
    }
  };
  const handler = createMcpHandler(async () => agentServer(await placed(), [events]), {
    onerror: (error) => {
      if (error !== asking.failure) onerror(error);
    },
  });
  const answer = await handler.fetch(c.req.raw, { authInfo });
  await asking.places;
  return answer;
}

/**
 * `/mcp`, for an agent holding a workspace's key or a token of a grant.
 *
 * @remarks
 * A handler is made for each request, around the caller the route verified, so the tools read who calls from it and
 * never from the SDK's optional `authInfo`; a handler holds nothing between requests (stateless, no notification bus
 * in use). The plan's events are one extension for the whole process ({@link planEventsExtension}): it keeps the poll
 * leases and push streams between requests, and keys each subscription by the verified client's principal, handed to
 * it in `authInfo`.
 */
export function mcpRoutes(app: Hono<Bound>, served: ServedWorkspaces): void {
  const onerror = (error: Error): void => {
    served.first().reporter.report(error, { source: 'mcp' });
  };
  const events = planEventsExtension(served, onerror);
  app.all('/mcp', async (c) => {
    try {
      return await answeredTo(c, { served, events, onerror }, await verifiedOf(c, served));
    } catch (error: unknown) {
      if (error instanceof OAuthError) return challenged(c, error);
      throw error;
    }
  });
}
