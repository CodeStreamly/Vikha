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
 * Any token that works is let in; the tools then follow its scopes ({@link agentServer}): a client allowed to read only
 * is refused every tool that records.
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
import { hasAgentKey } from './agentKey.ts';
import { agentServer, type Caller } from './agentTools.ts';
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

/** Whoever holds the token: the copy's key (every right; it never expires, a new key replaces it) or a grant's access token. */
function verifierFor(services: Services, resource: URL): OAuthTokenVerifier {
  return {
    verifyAccessToken: async (token: string): Promise<AuthInfo> => {
      if (await hasAgentKey(`Bearer ${token}`, services.agentKeys)) {
        return {
          token,
          clientId: KEY_CLIENT,
          scopes: scopesOf('propose'),
          expiresAt: Number.MAX_SAFE_INTEGER,
          resource,
        };
      }
      const verified = await services.tokens.verify(token, resource.href);
      if (verified === null) throw new OAuthError(OAuthErrorCode.InvalidToken, WHY);
      const { grant, expiresAt } = verified;
      return { token, clientId: grant.client, scopes: scopesOf(grant.rights), expiresAt, resource };
    },
  };
}

/** The verified caller, or the SDK's challenge answer, with the request's id on it. */
async function caller(c: Ctx, services: Services): Promise<AuthInfo | Response> {
  const resource = resourceOf(c);
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(resource);
  const header = c.req.header('Authorization');
  try {
    if (header !== undefined && !/^Bearer \S+$/u.test(header)) throw new OAuthError(OAuthErrorCode.InvalidToken, WHY);
    const verifier = verifierFor(services, resource);
    return await verifyBearerToken(header ?? null, {
      verifier,
      expectedResource: resource,
      resourceMetadataUrl,
    });
  } catch (error: unknown) {
    if (!(error instanceof OAuthError)) throw error;
    const answer = bearerAuthChallengeResponse(error, { resourceMetadataUrl });
    answer.headers.set('Cache-Control', 'no-store');
    answer.headers.set('X-Request-Id', c.get('requestId'));
    return answer;
  }
}

/** Whether the caller may record changes: its token carries the scope `propose`. */
function mayPropose(authInfo: AuthInfo | undefined): boolean {
  return authInfo?.scopes.includes('propose') === true;
}

/** Who calls: their rights, and whether they hold the copy's own key, which only its owner can issue. */
function callerOf(authInfo: AuthInfo | undefined): Caller {
  return { mayPropose: mayPropose(authInfo), isOwner: authInfo?.clientId === KEY_CLIENT };
}

/** `/mcp`, for an agent holding the copy's key or a token of a grant. */
export function mcpRoutes(app: Hono<Bound>, services: Services): void {
  const handler = createMcpHandler(({ authInfo }) => agentServer(services, callerOf(authInfo)), {
    onerror: (error) => {
      services.reporter.report(error, { source: 'mcp' });
    },
  });
  app.all('/mcp', async (c) => {
    const refusal = await caller(c, services);
    return refusal instanceof Response ? refusal : handler.fetch(c.req.raw, { authInfo: refusal });
  });
}
