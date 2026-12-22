// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy as the OAuth 2.1 authorization server of its own MCP entry: the two discovery documents, dynamic client
 * registration and the token endpoint (MCP 2026-07-28 authorization).
 *
 * @remarks
 * The copy's address is the one the request came to: `http` on this machine (127.0.0.1, localhost), `https` on any
 * other allowed host, which the copy is served on behind its proxy. The SDK builds the protected-resource document
 * and checks the issuer; the authorization server is the copy's own (the SDK's v1 server helpers are frozen for
 * Express only). A client registers with the copy; its tokens come from the workspace it was allowed in, the one its
 * code or refresh token is of. Answers follow RFC 6749 §5.2 and RFC 7591 §3.2: `{error, error_description}`, never cached.
 */
import { buildOAuthProtectedResourceMetadata, type OAuthMetadata } from '@modelcontextprotocol/server';
import type { Hono } from 'hono';
import { z } from 'zod';
import { AccessRefused, AGENT_RIGHTS } from '../domain/access.ts';
import { RefusedError } from '../domain/recording.ts';
import type { TokenAsk, Tokens } from '../application/tokens.ts';
import { json, siteOrigin, withBody, type Bound, type Ctx } from './answering.ts';
import { keyDigest } from './agentKey.ts';
import { firstLine, isMalformed } from './bodies.ts';
import type { ServedWorkspaces, Services } from './services.ts';

/** The largest registration or token request taken: 16 KB. */
const LIMIT = 16 * 1024;

/** The copy's MCP entry, the one resource its tokens are for. */
export function resourceOf(c: Ctx): URL {
  return new URL('/mcp', siteOrigin(c));
}

/** The authorization server's metadata (RFC 8414) at this origin. */
function serverMetadata(origin: string): OAuthMetadata {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/mcp/authorize`,
    token_endpoint: `${origin}/mcp/token`,
    registration_endpoint: `${origin}/mcp/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [...AGENT_RIGHTS],
  };
}

/** The protected resource's metadata (RFC 9728) for the request's origin. */
function resourceMetadata(c: Ctx): unknown {
  return buildOAuthProtectedResourceMetadata({
    oauthMetadata: serverMetadata(siteOrigin(c)),
    resourceServerUrl: resourceOf(c),
    scopesSupported: [...AGENT_RIGHTS],
    resourceName: 'Vikha',
  });
}

/** An OAuth error answer: 401 for an unknown client, else 400. */
export function refused(c: Ctx, code: string, description: string): Response {
  return json(c, code === 'invalid_client' ? 401 : 400, { error: code, error_description: description });
}

/** What a client sends to register (RFC 7591 §2): its redirect URIs and, if it likes, its name; the rest is ignored. */
const REGISTRATION = z.object({
  redirect_uris: z.array(z.string().max(2000)).max(20),
  client_name: z.string().max(200).optional(),
});

/** Register the client the body describes: 201 with what was registered, or 400 with why not. */
async function register(c: Ctx, served: ServedWorkspaces, text: string): Promise<Response> {
  try {
    const sent = REGISTRATION.parse(JSON.parse(text));
    const { access } = await served.registry();
    const client = await access.register({ name: sent.client_name ?? '', redirectUris: sent.redirect_uris });
    return json(c, 201, {
      client_id: client.id,
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  } catch (error: unknown) {
    if (isMalformed(error)) return refused(c, 'invalid_client_metadata', firstLine(error));
    if (error instanceof AccessRefused) return refused(c, error.code, error.message);
    if (error instanceof RefusedError) return refused(c, 'invalid_request', error.message);
    throw error;
  }
}

/** The fields of a query or a form under the names the use cases read them by; a field not sent is left out. */
export function fieldsOf<K extends string>(
  params: URLSearchParams,
  names: Readonly<Record<K, string>>,
): Partial<Record<K, string>> {
  const fields: Partial<Record<K, string>> = {};
  for (const key in names) {
    const value = params.get(names[key]);
    if (value !== null) fields[key] = value;
  }
  return fields;
}

/** The token request's form as the use cases read it. */
function tokenAskOf(form: URLSearchParams): TokenAsk {
  return fieldsOf(form, {
    clientId: 'client_id',
    code: 'code',
    redirectUri: 'redirect_uri',
    verifier: 'code_verifier',
    refreshToken: 'refresh_token',
    resource: 'resource',
  });
}

/**
 * The services of the workspace the code or the refresh token sent is of; those clients register in when no workspace
 * keeps it, which then refuse it.
 */
async function issuerOf(served: ServedWorkspaces, grantType: string | null, ask: TokenAsk): Promise<Services> {
  const isRefresh = grantType === 'refresh_token';
  const sent = isRefresh ? ask.refreshToken : ask.code;
  const found = sent === undefined ? null : await served.forCredential(isRefresh ? 'token' : 'code', keyDigest(sent));
  return found ?? (await served.registry());
}

/** The tokens the request asks these services for; null for a grant type the copy does not offer. */
async function givenBy(services: Services, grantType: string | null, ask: TokenAsk): Promise<Tokens | null> {
  if (grantType === 'authorization_code') return services.tokens.exchange(ask);
  return grantType === 'refresh_token' ? services.tokens.refresh(ask) : null;
}

/** Answer a token request's form: the tokens, or the OAuth error. */
async function token(c: Ctx, served: ServedWorkspaces, form: URLSearchParams): Promise<Response> {
  const grantType = form.get('grant_type');
  const ask = tokenAskOf(form);
  try {
    const tokens = await givenBy(await issuerOf(served, grantType, ask), grantType, ask);
    if (tokens !== null) return tokensAnswer(c, tokens);
    return refused(c, 'unsupported_grant_type', 'Only authorization_code and refresh_token are offered');
  } catch (error: unknown) {
    if (error instanceof AccessRefused) return refused(c, error.code, error.message);
    throw error;
  }
}

/** The token answer of RFC 6749 §5.1. */
function tokensAnswer(c: Ctx, tokens: Tokens): Response {
  return json(c, 200, {
    access_token: tokens.access,
    token_type: 'Bearer',
    expires_in: tokens.expiresIn,
    refresh_token: tokens.refresh,
    scope: tokens.scope,
  });
}

/** The request's form body, or null when it is none or larger than the limit. */
async function formOf(c: Ctx): Promise<URLSearchParams | null> {
  const isForm = c.req.header('Content-Type')?.startsWith('application/x-www-form-urlencoded') === true;
  const text = await c.req.text();
  return !isForm || text === '' || text.length > LIMIT ? null : new URLSearchParams(text);
}

/** The discovery documents, `/mcp/register` and `/mcp/token`. */
export function oauthRoutes(app: Hono<Bound>, served: ServedWorkspaces): void {
  app.get('/.well-known/oauth-protected-resource', (c) => json(c, 200, resourceMetadata(c)));
  app.get('/.well-known/oauth-protected-resource/mcp', (c) => json(c, 200, resourceMetadata(c)));
  app.get('/.well-known/oauth-authorization-server', (c) => json(c, 200, serverMetadata(siteOrigin(c))));
  app.post('/mcp/register', (c) => withBody(c, LIMIT, (text) => register(c, served, text)));
  app.post('/mcp/token', async (c) => {
    const form = await formOf(c);
    if (form === null) return refused(c, 'invalid_request', 'A form body of at most 16 KB is expected');
    return token(c, served, form);
  });
}
