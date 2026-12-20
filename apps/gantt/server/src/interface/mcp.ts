// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's entry: MCP over stateless Streamable HTTP at `/mcp`, behind the copy's agent key or a token its own
 * authorization server issued.
 *
 * @remarks
 * Each request gets a fresh server from {@link agentServer} (MCP 2026-07-28, and the 2025 revision served the same
 * stateless way), answered as one JSON body or, when the exchange needs it, an event stream. The SDK's bearer check
 * (`verifyBearerToken`) runs the copy's verifier and answers a refusal as MCP authorization says: 401 with a Bearer
 * challenge naming the protected-resource metadata, so a client finds the copy's sign-in by itself, and no tool runs.
 * Any token that works is let in while the person who allowed its grant is in the workspace; the tools then follow its
 * scopes and that person's access now ({@link agentServer}, `agentReach.ts`): a client allowed to read only is refused
 * every tool that records, and one allowed by a person without the money right reads no money. The copy's agent key
 * stays the owner's access.
 *
 * The entry serves the copy's first workspace (`ServedWorkspaces.first`): its key, its grants and its plan, until the
 * entry follows the workspace each grant was made in (#245).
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
} from '@modelcontextprotocol/server';
import type { Hono } from 'hono';
import { scopeOf, type AgentRights } from '../domain/access.ts';
import { planEventsExtension } from './agentEvents.ts';
import { hasAgentKey } from './agentKey.ts';
import type { Caller } from './agentAnswers.ts';
import { keyPrincipal, OWNERS, reachOfGrant, tokenPrincipal, type Reach } from './agentReach.ts';
import { agentServer } from './agentTools.ts';
import type { Bound, Ctx } from './answering.ts';
import { resourceOf } from './oauth.ts';
import type { Services } from './services.ts';

/** The client the copy's key stands for. */
const KEY_CLIENT = 'agent-key';

/** The scopes of a grant of these rights, as the SDK lists them. */
function scopesOf(rights: AgentRights): string[] {
  return scopeOf(rights).split(' ');
}

/** Why a call without a credential that works is refused. */
const WHY = "An agent connects through the copy's sign-in, or with its key (the command agent-key on the copy)";

/** Why a token of a grant whose person is no longer in the workspace is refused. */
const LEFT =
  'The person who allowed this client is not in the workspace, or was never recorded: someone in it allows the client again';

/**
 * Whoever holds the token; a grant's reach handed to `found`.
 *
 * @remarks
 * The copy's key is the owner's (it never expires, a new key replaces it), the reach the caller starts from; a grant's
 * access token reaches as its person may now. The principal the plan's events key a subscription by, and check it
 * with again, rides in `extra`.
 */
function verifierFor(services: Services, resource: URL, found: (reach: Reach) => void): OAuthTokenVerifier {
  return {
    verifyAccessToken: async (token: string): Promise<AuthInfo> => {
      if (await hasAgentKey(`Bearer ${token}`, services.agentKeys)) {
        const extra = { principal: keyPrincipal(token) };
        return {
          token,
          clientId: KEY_CLIENT,
          scopes: scopesOf('propose'),
          expiresAt: Number.MAX_SAFE_INTEGER,
          resource,
          extra,
        };
      }
      const verified = await services.tokens.verify(token, resource.href);
      if (verified === null) throw new OAuthError(OAuthErrorCode.InvalidToken, WHY);
      const { grant, expiresAt, digest } = verified;
      const reach = await reachOfGrant(services, grant);
      if (reach === null) throw new OAuthError(OAuthErrorCode.InvalidToken, LEFT);
      found(reach);
      const extra = { principal: tokenPrincipal(digest) };
      return { token, clientId: grant.client, scopes: scopesOf(grant.rights), expiresAt, resource, extra };
    },
  };
}

/** The verified caller and their reach, or the SDK's challenge answer, with the request's id on it. */
async function caller(c: Ctx, services: Services): Promise<[AuthInfo, Reach] | Response> {
  const resource = resourceOf(c);
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(resource);
  const header = c.req.header('Authorization');
  try {
    if (header !== undefined && !/^Bearer \S+$/u.test(header)) throw new OAuthError(OAuthErrorCode.InvalidToken, WHY);
    let reach: Reach = OWNERS;
    const verifier = verifierFor(services, resource, (seen) => {
      reach = seen;
    });
    const verified = await verifyBearerToken(header ?? null, {
      verifier,
      expectedResource: resource,
      resourceMetadataUrl,
    });
    return [verified, reach];
  } catch (error: unknown) {
    if (!(error instanceof OAuthError)) throw error;
    const answer = bearerAuthChallengeResponse(error, { resourceMetadataUrl });
    answer.headers.set('Cache-Control', 'no-store');
    answer.headers.set('X-Request-Id', c.get('requestId'));
    return answer;
  }
}

/**
 * Who calls: their rights, whether they hold the copy's own key (which only its owner can issue), the entry they
 * reached, and the access and person they act with.
 */
function callerOf([authInfo, reach]: [AuthInfo, Reach], entry: URL): Caller {
  return {
    mayPropose: authInfo.scopes.includes('propose'),
    isOwner: authInfo.clientId === KEY_CLIENT,
    entry,
    ...reach,
  };
}

/**
 * `/mcp`, for an agent holding the copy's key or a token of a grant.
 *
 * @remarks
 * A handler is made for each request, around the caller the route verified, so the tools read who calls from it and
 * never from the SDK's optional `authInfo`; a handler holds nothing between requests (stateless, no notification bus
 * in use). The plan's events are one extension for the whole process ({@link planEventsExtension}): it keeps the poll
 * leases and push streams between requests, and keys each subscription by the verified client's principal, handed to
 * it in `authInfo`.
 */
export function mcpRoutes(app: Hono<Bound>, services: Services): void {
  const onerror = (error: Error): void => {
    services.reporter.report(error, { source: 'mcp' });
  };
  const events = planEventsExtension(services, onerror);
  app.all('/mcp', async (c) => {
    const verified = await caller(c, services);
    if (verified instanceof Response) return verified;
    const agent = callerOf(verified, resourceOf(c));
    const handler = createMcpHandler(() => agentServer(services, agent, [events]), { onerror });
    return handler.fetch(c.req.raw, { authInfo: verified[0] });
  });
}
