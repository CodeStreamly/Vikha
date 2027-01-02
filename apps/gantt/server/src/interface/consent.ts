// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The authorization endpoint and the consent window behind it: `/mcp/authorize` checks the client's request and shows
 * the page's consent window (the design system's ClientConsent), which asks `/mcp/consent` what to show and sends the
 * person's answer there.
 *
 * @remarks
 * `/connect` is the window alone, where a sign-in started from it ends: it reads nothing of the request and always sends
 * the page, so opening it sends the browser nowhere and issues nothing. The page asks `/mcp/consent` there as well, which
 * checks the request again.
 *
 * A request whose client or redirect URI is in doubt is refused here, in place, never redirected (OAuth 2.1 §4.1.2.1).
 * So is any other that does not hold, unless the person signed in let that client in themselves: theirs goes back to it
 * with its state (RFC 9700 §4.11.2). The window is told the host the access would go to, beside the name the client gave
 * itself, and is never framed (RFC 9700 §4.16).
 * The answer is a JSON post from the copy's own page: a page on another site cannot send it (the Origin check and
 * the preflight its content type needs, which the server never grants). Anyone in the workspace but a client
 * may allow a client: the code, and the grant it starts, carry the person signed in, whose access its agent then reads with
 * (`agentReach.ts`); a copy without sign-in records nobody, and its agent works with the owner's access.
 *
 * The window is told every workspace the browser knows (`places`, the rows of `clientPlaces.ts`), and the client is let
 * into the ones its answer names, `{"request", "answer": "allow", "workspaces": [{"id", "rights"}]}`: all of them at
 * once, each with its rights and for the person signed in there, or none (`consentPlaces.ts`). `workspaces` are those
 * the person signed in belongs to and may let a client into, for an answer that names one, `{"request", "answer": "allow", "rights", "workspace"}`:
 * it lets the client into that one, 403 where the person's role is `client`, and it goes on in the others the same
 * person gave it (`domain/replacing.ts`). What is open on the page later changes nothing.
 * A client registers with the copy, before anybody chose.
 *
 * @security the workspaces an AI client is allowed in - ones the person who allows it is an active member of, no other
 */
import type { Hono } from 'hono';
import { CONSENT_PAGE } from '@vikha/domain';
import { z } from 'zod';
import { cancelled, type Asked, type AuthorizationAsk } from '../application/access.ts';
import type { Membership } from '../application/workspacePorts.ts';
import { AccessRefused, type GrantPerson } from '../domain/access.ts';
import { mailboxOf } from '../domain/enteredNames.ts';
import { json, sent, withBody, type Bound, type Ctx } from './answering.ts';
import { firstLine, isMalformed } from './bodies.ts';
import { CHOICE, placesIn, shownPlaces } from './clientPlaces.ts';
import { NOT_BY_ROLE } from './clientsHere.ts';
import { letInto, offeredTo } from './consentPlaces.ts';
import { fieldsOf, refused, resourceOf } from './oauth.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { ServedWorkspaces, Services, Site } from './services.ts';
import { requesterOf } from './signIn.ts';
import { ownPage } from './pages.ts';

/** The page that holds the consent window, in the page's folder. */
const WINDOW = { path: '/consent.html', what: 'consent page' };

/** The largest answer taken: 16 KB. */
const LIMIT = 16 * 1024;

/** Allow: the request as the window got it, the rights and the workspace chosen (it may go unsaid when there is one). */
const ALLOW = z
  .object({
    request: z.string().max(4096),
    answer: z.literal('allow'),
    rights: z.enum(['read', 'propose']),
    workspace: z.string().max(100).nullish(),
  })
  .strict();

/** Allow in every workspace chosen, each with its rights. */
const ALLOW_IN = z
  .object({ request: z.string().max(4096), answer: z.literal('allow'), workspaces: CHOICE.min(1) })
  .strict();

/** The person's answer: Allow in one workspace or in several, or Cancel with the request as the window got it. */
const ANSWER = z.union([
  ALLOW,
  ALLOW_IN,
  z.object({ request: z.string().max(4096), answer: z.literal('cancel') }).strict(),
]);

/** The answer to an Allow that names no workspace while the person is in several, or in none. */
const CHOOSE = 'Choose the workspace the client may work in';

/** The answer to an Allow for a workspace the person is not in. */
const NOT_IN = 'You are not in this workspace';

/** A workspace an answer may name, and the role there of whoever answers. */
type Choice = Pick<Membership, 'id' | 'name' | 'role'>;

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

/** Whether the person's role in the workspace lets a client into it. */
function mayLetIn({ role }: Choice): boolean {
  return role !== 'client';
}

/** The request's query string. */
function queryOf(c: Ctx): string {
  return new URL(c.req.url).search;
}

/** The request in the query checked: what it asks, or why it is refused. */
async function checked(c: Ctx, served: ServedWorkspaces, query: string): Promise<Asked | AccessRefused> {
  try {
    const { access } = await served.registry();
    return await access.check(askOf(query), resourceOf(c).href, () => requesterOf(c, served));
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

/** The workspaces an answer may name one of: the person's own, at a workspace's address that one alone, or the copy's first where a request names nobody. */
async function choicesOf(c: Ctx, served: ServedWorkspaces): Promise<readonly Choice[]> {
  const person = c.get('signedIn');
  const at = c.get('at');
  if (person !== undefined) {
    const theirs = await served.switcher.memberships(person.email);
    return at === undefined ? theirs : theirs.filter(({ id }) => id === at.id);
  }
  const held = served.first().workspace.held();
  return held === null ? [] : [{ id: held.id, name: held.name, role: 'owner' }];
}

/** Who is signed in, whose access the client gets: no email for a name typed here; null on a copy without sign-in. */
function personIn(c: Ctx): { readonly name: string; readonly email: string | null } | null {
  const person = c.get('signedIn');
  return person === undefined ? null : { name: person.name, email: mailboxOf(person.email) };
}

/** A character that is not drawn, or turns the ones after it around: a name with it could hide the host told beside it. */
const UNDRAWN = /\p{C}/gu;

/** What the window shows: the client's name and the host its access goes to, who is signed in, the workspaces to choose from, the one open and the rows. */
async function shown(c: Ctx, served: ServedWorkspaces, asked: Asked): Promise<Response> {
  const workspaces = (await choicesOf(c, served)).filter(mayLetIn).map(({ id, name }) => ({ id, name }));
  const workspace = servicesIn(c).workspace.held()?.id ?? null;
  const places = shownPlaces(c, await offeredTo(c, served, asked.client));
  const client = { name: asked.client.name.replaceAll(UNDRAWN, ''), host: new URL(asked.redirectUri).host };
  return json(c, 200, { client, person: personIn(c), workspaces, workspace, places });
}

/** The person signed in who answers, as the grant names them; null on a copy without sign-in. */
function answering(c: Ctx): GrantPerson | null {
  const person = c.get('signedIn');
  return person === undefined ? null : { email: person.email.toLowerCase(), name: person.name };
}

/** The services of the workspace with this id for the person who answers; null when they are not in it. */
async function chosenIn(c: Ctx, served: ServedWorkspaces, id: string): Promise<Services | null> {
  const person = c.get('signedIn');
  const services = person === undefined ? served.first() : await served.forPerson(person.email, id);
  return services.workspace.held()?.id === id ? services : null;
}

/** The id of the workspace the answer names, or of the only one offered, or of the person's only one. */
function namedIn(answer: z.infer<typeof ALLOW>, choices: readonly Choice[]): string | undefined {
  const [only, ...more] = choices.some(mayLetIn) ? choices.filter(mayLetIn) : choices;
  return answer.workspace ?? (more.length === 0 ? only?.id : undefined);
}

/** The client allowed in the workspace the answer names, or in the person's only one: where the person goes. */
async function allowed(
  c: Ctx,
  served: ServedWorkspaces,
  [asked, answer]: [Asked, z.infer<typeof ALLOW>],
): Promise<Response> {
  const choices = await choicesOf(c, served);
  const id = namedIn(answer, choices);
  if (id === undefined) return json(c, 400, { error: CHOOSE, redirect: null });
  const chosen = choices.find((choice) => choice.id === id);
  const services = chosen === undefined ? null : await chosenIn(c, served, id);
  if (services === null) return json(c, 403, { error: NOT_IN, redirect: null });
  if (chosen !== undefined && !mayLetIn(chosen)) return json(c, 403, { error: NOT_BY_ROLE, redirect: null });
  const place = { workspace: id, rights: answer.rights, person: answering(c) };
  return json(c, 200, { redirect: await services.access.allow(asked, [place]) });
}

/** Where the person goes after their answer: the client's redirect URI with the code, or with access_denied. */
async function answered(c: Ctx, served: ServedWorkspaces, text: string): Promise<Response> {
  try {
    const answer = ANSWER.parse(JSON.parse(text));
    const asked = await checked(c, served, answer.request);
    if (asked instanceof AccessRefused) return json(c, 400, { error: asked.message, redirect: asked.back });
    if (answer.answer === 'cancel') return json(c, 200, { redirect: cancelled(asked) });
    if ('workspaces' in answer) return await letInto(c, served, [asked, placesIn(answer.workspaces)]);
    return await allowed(c, served, [asked, answer]);
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: firstLine(error), redirect: null });
    throw error;
  }
}

/** `/mcp/authorize`, the window's own `/connect`, and `/mcp/consent`. */
export function consentRoutes(app: Hono<Bound>, served: ServedWorkspaces, site: Site): void {
  app.get('/mcp/authorize', async (c) => {
    const asked = await checked(c, served, queryOf(c));
    return asked instanceof AccessRefused ? refusedAtAuthorize(c, asked) : ownPage(c, site, WINDOW);
  });
  app.get(CONSENT_PAGE, (c) => ownPage(c, site, WINDOW));
  app.get('/mcp/consent', async (c) => {
    const asked = await checked(c, served, queryOf(c));
    return asked instanceof AccessRefused ? refused(c, asked.code, asked.message) : shown(c, served, asked);
  });
  app.post('/mcp/consent', (c) => withBody(c, LIMIT, (text) => answered(c, served, text)));
}
