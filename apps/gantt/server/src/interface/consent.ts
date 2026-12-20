// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The authorization endpoint and the consent window behind it: `/mcp/authorize` checks the client's request and shows
 * the page's consent window (the design system's ClientConsent), which asks `/mcp/consent` what to show and sends the
 * person's answer there.
 *
 * @remarks
 * A request whose client or redirect URI is in doubt is answered here, to the person, never redirected (OAuth 2.1
 * §4.1.2.1); any other refusal goes back to the client with its state. The window is never framed (RFC 9700 §4.16).
 * The answer is a JSON post from the copy's own page: a page on another site cannot send it (the Origin check and
 * the preflight its content type needs, which the server never grants). Anyone in the workspace may allow a client:
 * the code, and the grant it starts, carry the person signed in, whose access its agent then reads with
 * (`agentReach.ts`); a copy without sign-in records nobody, and its agent works with the owner's access.
 *
 * The window, its answer and the authorization endpoint, like the rest of the agents' entry, serve the copy's first
 * workspace until the entry follows each workspace (#245): a client is allowed there only, by a person the rights
 * guard found in it (`requestWorkspace.ts`), whichever workspace their other requests are served from.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import { cancelled, type Asked, type AuthorizationAsk } from '../application/access.ts';
import { AccessRefused, type GrantPerson } from '../domain/access.ts';
import { json, sent, withBody, type Bound, type Ctx } from './answering.ts';
import { firstLine, isMalformed } from './bodies.ts';
import { fieldsOf, refused, resourceOf } from './oauth.ts';
import type { Services, Site } from './services.ts';
import { ownPage } from './pages.ts';

/** The page that holds the consent window, in the page's folder. */
const CONSENT_PAGE = { path: '/consent.html', what: 'consent page' };

/** The largest answer taken: 8 KB. */
const LIMIT = 8 * 1024;

/** The person's answer: the request as the window got it, Allow with the rights chosen, or Cancel. */
const ANSWER = z.union([
  z.object({ request: z.string().max(4096), answer: z.literal('allow'), rights: z.enum(['read', 'propose']) }).strict(),
  z.object({ request: z.string().max(4096), answer: z.literal('cancel') }).strict(),
]);

/** The authorization request a query string holds (OAuth 2.1 §4.1.1, RFC 7636, RFC 8707). */
function askOf(query: string): AuthorizationAsk {
  return fieldsOf(new URLSearchParams(query), {
    responseType: 'response_type',
    clientId: 'client_id',
    redirectUri: 'redirect_uri',
    challenge: 'code_challenge',
    challengeMethod: 'code_challenge_method',
    state: 'state',
    resource: 'resource',
  });
}

/** The request's query string. */
function queryOf(c: Ctx): string {
  return new URL(c.req.url).search;
}

/** The request in the query checked: what it asks, or why it is refused. */
async function checked(c: Ctx, services: Services, query: string): Promise<Asked | AccessRefused> {
  try {
    return await services.access.check(askOf(query), resourceOf(c).href);
  } catch (error: unknown) {
    if (error instanceof AccessRefused) return error;
    throw error;
  }
}

/** A refusal at the authorization endpoint: back to the client when it may go there, else told to the person. */
function refusedAtAuthorize(c: Ctx, refusal: AccessRefused): Response {
  if (refusal.back === null) return refused(c, refusal.code, refusal.message);
  const answer = sent(c, 302, { body: '', type: 'text/plain; charset=utf-8' });
  answer.headers.set('Location', refusal.back);
  return answer;
}

/** What the window shows: the client's name and the copy as the one workspace. */
function shown(c: Ctx, asked: Asked): Response {
  const host = resourceOf(c).hostname;
  return json(c, 200, { client: { name: asked.client.name }, workspaces: [{ id: 'copy', name: host }] });
}

/** The person signed in who answers, as the grant names them; null on a copy without sign-in. */
function answering(c: Ctx): GrantPerson | null {
  const person = c.get('signedIn');
  return person === undefined ? null : { email: person.email.toLowerCase(), name: person.name };
}

/** Where the person goes after their answer: the client's redirect URI with the code, or with access_denied. */
async function answered(c: Ctx, services: Services, text: string): Promise<Response> {
  try {
    const answer = ANSWER.parse(JSON.parse(text));
    const asked = await checked(c, services, answer.request);
    if (asked instanceof AccessRefused) return json(c, 400, { error: asked.message, redirect: asked.back });
    const redirect =
      answer.answer === 'allow' ? await services.access.allow(asked, answer.rights, answering(c)) : cancelled(asked);
    return json(c, 200, { redirect });
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: firstLine(error), redirect: null });
    throw error;
  }
}

/** `/mcp/authorize` and `/mcp/consent`. */
export function consentRoutes(app: Hono<Bound>, services: Services, site: Site): void {
  app.get('/mcp/authorize', async (c) => {
    const asked = await checked(c, services, queryOf(c));
    return asked instanceof AccessRefused ? refusedAtAuthorize(c, asked) : ownPage(c, site, CONSENT_PAGE);
  });
  app.get('/mcp/consent', async (c) => {
    const asked = await checked(c, services, queryOf(c));
    return asked instanceof AccessRefused ? refused(c, asked.code, asked.message) : shown(c, asked);
  });
  app.post('/mcp/consent', (c) => withBody(c, LIMIT, (text) => answered(c, services, text)));
}
