// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Letting an outside AI client in: it registers, asks to be allowed, and the person allows or cancels.
 *
 * @remarks
 * OAuth 2.1 with PKCE as MCP 2026-07-28 authorization uses it: a public client (no secret), dynamic registration
 * (RFC 7591), S256 only, and the copy's MCP entry as the one resource (RFC 8707). The code names the person who
 * allowed the client, and its grant carries them, so the client's agent works with their access; on a copy without
 * sign-in it names nobody, and whoever can open the copy's page allows a client with the owner's access, the same
 * trust as the workspace's agent key.
 */
import {
  AccessRefused,
  CODE_SECONDS,
  isChallenge,
  isRegisteredRedirect,
  MOST_REDIRECTS,
  redirectProblem,
  type AgentClient,
  type CodePlace,
  type Grant,
} from '../domain/access.ts';
import type { AgentAccessStore, AgentConnections, Moment, Secrets } from './ports.ts';

/** What a client sends to register: its name and the redirect URIs it will use. */
export interface Registration {
  readonly name: string;
  readonly redirectUris: readonly string[];
}

/** A request's parameters of these names, each as the client sent it or absent. */
export type Sent<K extends string> = Readonly<Partial<Record<K, string | undefined>>>;

/** An authorization request as the client sent it. */
export type AuthorizationAsk = Sent<
  'responseType' | 'clientId' | 'redirectUri' | 'challenge' | 'challengeMethod' | 'state' | 'resource'
>;

/** A request found sound: the client, where to send the person back, the challenge, the resource and the state. */
export interface Asked {
  readonly client: AgentClient;
  readonly redirectUri: string;
  readonly challenge: string;
  readonly resource: string;
  readonly state: string | null;
}

/** Who sends an authorization request: by email the person signed in, by none whoever opens a copy that names nobody. */
export interface Requester {
  readonly email: string | null;
}

/** Asks who sends the request; null for somebody the copy does not know. */
type Asking = () => Promise<Requester | null>;

/** What the access use cases need: a workspace's store, the copy's connections, the secrets and now. */
export interface AccessParts {
  readonly store: AgentAccessStore;
  readonly whole: AgentConnections;
  readonly secrets: Secrets;
  readonly moment: Moment;
}

/** The name a client is shown by when it gave none. */
const NAMELESS = 'An MCP client';

/** Where the person goes back to: the redirect URI with these parameters and the client's state. */
function backTo(asked: Pick<Asked, 'redirectUri' | 'state'>, params: Readonly<Record<string, string>>): string {
  const url = new URL(asked.redirectUri);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  if (asked.state !== null) url.searchParams.set('state', asked.state);
  return url.href;
}

/** Whether the resource a client names is this copy's MCP entry; an absent one means it. */
export function isOurResource(given: string | undefined, resource: string): boolean {
  return given === undefined || given.replace(/\/$/u, '') === resource.replace(/\/$/u, '');
}

/** Whether one of these grants is of whoever asks: of their email or, on a copy that names nobody, of nobody. */
function hasLetIn(requester: Requester | null, standing: readonly Grant[]): boolean {
  if (requester === null) return false;
  const email = requester.email?.toLowerCase();
  return standing.some(({ person }) => person?.email === email);
}

/** The client and its redirect URI, or a refusal the person sees: neither may be in doubt before a redirect. */
async function clientOf(whole: AgentConnections, ask: AuthorizationAsk): Promise<[AgentClient, string]> {
  const client = ask.clientId === undefined ? null : await whole.client(ask.clientId);
  if (client === null) throw new AccessRefused('invalid_client', 'This client is not registered with the copy');
  const uri = ask.redirectUri;
  if (uri === undefined || !isRegisteredRedirect(client.redirectUris, uri)) {
    throw new AccessRefused('invalid_request', 'The redirect URI is not one the client registered');
  }
  return [client, uri];
}

/** A sound client's request: its S256 challenge, or why it does not hold as an OAuth error code and a description. */
function challengeOf(ask: AuthorizationAsk, resource: string): string | [string, string] {
  if (ask.responseType !== 'code') return ['unsupported_response_type', 'Only the code flow is offered'];
  const { challenge } = ask;
  if (ask.challengeMethod !== 'S256' || challenge === undefined || !isChallenge(challenge)) {
    return ['invalid_request', 'A PKCE challenge with the method S256 is required'];
  }
  if (!isOurResource(ask.resource, resource)) return ['invalid_target', 'The resource is not this copy’s MCP entry'];
  return challenge;
}

/** The registration, the authorization request and the person's answer to it. */
export class AgentAccess {
  readonly #parts: AccessParts;

  /** Over this store, these secrets and this clock. */
  constructor(parts: AccessParts) {
    this.#parts = parts;
  }

  /**
   * Register a client: a new id, its name and its redirect URIs.
   *
   * @throws AccessRefused `invalid_redirect_uri` when a redirect URI may not be used, or there are none or too many.
   */
  async register(sent: Registration): Promise<AgentClient> {
    const count = sent.redirectUris.length;
    if (count === 0 || count > MOST_REDIRECTS) {
      throw new AccessRefused('invalid_redirect_uri', `Between 1 and ${String(MOST_REDIRECTS)} redirect URIs`);
    }
    const problem = sent.redirectUris.map(redirectProblem).find((found) => found !== null);
    if (problem !== undefined) throw new AccessRefused('invalid_redirect_uri', problem);
    const name = sent.name.trim() === '' ? NAMELESS : sent.name.trim();
    const client = { id: this.#parts.secrets.id(), name, redirectUris: [...sent.redirectUris] };
    await this.#parts.store.addClient(client);
    return client;
  }

  /**
   * Check an authorization request for this resource; who sends it is asked only of one that does not hold.
   *
   * @throws AccessRefused when it does not hold; with the address that hands the refusal back to the client once the
   * client and its redirect URI are sound and whoever asks let the client in themselves. What asking throws.
   *
   * @security a request that does not hold - anybody registers a client, so a browser is sent on by itself only to one
   * that its own person let in (RFC 9700 §4.11.2); unless told who asks, to none
   */
  async check(ask: AuthorizationAsk, resource: string, asking: Asking = () => Promise.resolve(null)): Promise<Asked> {
    const [client, redirectUri] = await clientOf(this.#parts.whole, ask);
    const state = ask.state ?? null;
    const challenge = challengeOf(ask, resource);
    if (typeof challenge !== 'string') {
      const [code, description] = challenge;
      const isTrusted = hasLetIn(await asking(), await this.standing(client.id));
      const back = backTo({ redirectUri, state }, { error: code, error_description: description });
      throw new AccessRefused(code, description, isTrusted ? back : null);
    }
    return { client, redirectUri, challenge, resource, state };
  }

  /** Every workspace this client works in now, by whoever let it in there. */
  standing(client: string): Promise<Grant[]> {
    return this.#parts.whole.ofClient(client);
  }

  /**
   * The person allowed the client into these workspaces, each with its rights and who allowed it there (nobody on a
   * copy without sign-in): one one-time code for them all is kept, and the address that hands it over is given.
   *
   * @remarks
   * Nothing changes in any of them until the client exchanges the code; then it also leaves the ones named without
   * rights.
   */
  async allow(asked: Asked, places: readonly CodePlace[]): Promise<string> {
    const { secrets, whole, moment } = this.#parts;
    const code = secrets.secret();
    await whole.keepCode(asked.client, {
      digest: secrets.digest(code),
      connection: secrets.id(),
      client: asked.client.id,
      redirectUri: asked.redirectUri,
      challenge: asked.challenge,
      resource: asked.resource,
      expiresAt: moment.seconds() + CODE_SECONDS,
      places,
    });
    return backTo(asked, { code });
  }
}

/** The address that tells the client the person cancelled: the spec's `access_denied`. */
export function cancelled(asked: Asked): string {
  return backTo(asked, { error: 'access_denied', error_description: 'The person cancelled' });
}
