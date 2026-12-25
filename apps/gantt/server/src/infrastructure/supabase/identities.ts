// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in server as Supabase Auth runs it: its REST API asked with `fetch`, no client library.
 *
 * @remarks
 * Supabase Auth's API (its OpenAPI file and handlers, read 2026-12-17): `GET /authorize` with the provider, the way
 * back and an s256 challenge sends the browser to the provider and back with a `code`; `POST /token` with
 * `grant_type=pkce` (the code and its verifier; the server checks its own state and nonce with the provider) or `grant_type=refresh_token` gives a session; `GET /user` checks an
 * access token; `POST /logout?scope=local` ends its session.
 * Each call carries the project's public `apikey`. The browser reaches the server at `browser`, this server at
 * `server` (inside a container they differ). Which providers are on is the server's own configuration; `ways` names
 * the ones the page offers.
 */
import { z } from 'zod';
import type { Identities } from '../../application/ports.ts';
import type {
  Exchanged,
  Session,
  SignedIn,
  SignInAnswer,
  SignInAsked,
  SignInProof,
} from '../../application/signInPorts.ts';
import { fetchSend, HttpStatusError, type HttpAnswer, type Send } from '../http.ts';

/** Seconds before a call to the sign-in server is given up. */
const TIMEOUT = 15;

/** A session as the server gives it. */
const SESSION = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1) });

/**
 * A person as the server gives them.
 *
 * @remarks
 * `user_metadata` is the person's own to change (`PUT /user`), so only the name and the photo are read from it. Whether
 * the email is confirmed comes from `email_confirmed_at`, and a company account's domain (Google's `hd` claim) from the
 * identities, which only the server writes.
 */
const USER = z.object({
  id: z.string().min(1),
  email: z.string().min(1),
  email_confirmed_at: z.string().nullable().optional(),
  user_metadata: z
    .object({
      full_name: z.string().optional(),
      name: z.string().optional(),
      picture: z.string().optional(),
      avatar_url: z.string().optional(),
    })
    .optional(),
  identities: z
    .array(
      z.object({
        provider: z.string().optional(),
        identity_data: z.object({ custom_claims: z.object({ hd: z.string().optional() }).optional() }).optional(),
      }),
    )
    .optional(),
});

/** A person in Vikha's words, from the server's user and what their provider gave. */
function personOf(user: z.infer<typeof USER>): SignedIn {
  const given = user.user_metadata ?? {};
  return {
    id: user.id,
    email: user.email,
    name: given.full_name ?? given.name ?? user.email,
    picture: given.picture ?? given.avatar_url ?? null,
    emailVerified: (user.email_confirmed_at ?? '') !== '',
    domain: domainOf(user),
    ways: (user.identities ?? []).flatMap((identity) => identity.provider ?? []),
  };
}

/** The company domain the first identity that names one gives; null for a personal account. */
function domainOf(user: z.infer<typeof USER>): string | null {
  const domains = (user.identities ?? []).map((identity) => identity.identity_data?.custom_claims?.hd);
  return domains.find((domain) => domain !== undefined) ?? null;
}

/** One call: its method and path, the JSON it sends, the person's access token. */
interface Call {
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly sent?: object;
  readonly access?: string;
}

/** Where the server is and what it takes. */
export interface SupabaseAuth {
  /** The Auth API as the browser reaches it, e.g. http://127.0.0.1:63221/auth/v1. */
  readonly browser: string;
  /** The Auth API as this server reaches it. */
  readonly server: string;
  /** The project's public (anon or publishable) key. */
  readonly key: string;
  /** The providers the page offers, as the server names them. */
  readonly ways: readonly string[];
}

/**
 * An error as the server gives it: `msg` in its newer answers, `error_description` in the older ones; `error_code` says
 * which it is, where the server is new enough to give one.
 */
const REFUSAL = z.object({ msg: z.string(), error_description: z.string(), error_code: z.string() }).partial();

/** The statuses of «not now»: a timeout, a conflict of requests, too many of them. */
const NOT_NOW = [408, 409, 429];

/** The codes of «not now», whatever status they come with; an answer without a code is none of them. */
const NOT_NOW_CODES: readonly (string | undefined)[] = [
  'over_request_rate_limit',
  'request_timeout',
  'conflict',
  'unexpected_failure',
  'hook_timeout',
  'hook_timeout_after_retry',
];

/** The JSON of an answer; one that is not JSON is an error that says so. */
function jsonOf(answer: HttpAnswer): unknown {
  try {
    return JSON.parse(answer.text);
  } catch (error: unknown) {
    throw new Error(`The sign-in server answered ${String(answer.status)} without JSON`, { cause: error });
  }
}

/** What an error says in its JSON; nothing when it is not JSON at all. */
function errorIn(answer: HttpAnswer): z.infer<typeof REFUSAL> {
  return REFUSAL.safeParse(answer.text.startsWith('{') ? jsonOf(answer) : null).data ?? {};
}

/** The reason a refusal gives; none when it says none. */
function reasonOf(answer: HttpAnswer): string | undefined {
  const { msg, error_description: older } = errorIn(answer);
  return msg ?? older;
}

/** The session in a 200 answer. */
function sessionOf(answer: HttpAnswer): Session {
  const parsed = SESSION.parse(jsonOf(answer));
  return { access: parsed.access_token, refresh: parsed.refresh_token };
}

/** Is this the server refusing the request (4xx), not failing at it? */
function isRefusal(answer: HttpAnswer): boolean {
  return answer.status >= 400 && answer.status < 500;
}

/** Is this the server's word that the session opens nothing? «Not now» is not: it counts as the server failing. */
function isSessionRefused(answer: HttpAnswer): boolean {
  if (!isRefusal(answer) || NOT_NOW.includes(answer.status)) return false;
  return !NOT_NOW_CODES.includes(errorIn(answer).error_code);
}

/** Supabase Auth over plain HTTP. */
export class SupabaseIdentities implements Identities {
  /** None: the server takes each answer itself and sends it on to the address its sign-in began at. */
  readonly returns = null;
  readonly #auth: SupabaseAuth;
  readonly #send: Send;

  /** The server here, asked with this sender (`fetch` by default). */
  constructor(auth: SupabaseAuth, send: Send = fetchSend) {
    this.#auth = auth;
    this.#send = send;
  }

  /** The providers the page offers. */
  ways(): readonly string[] {
    return this.#auth.ways;
  }

  /**
   * The server's authorize address for the provider, with the PKCE challenge and the way back.
   *
   * @remarks
   * `prompt` goes on to the provider, which then asks which account to sign in with (`google/identities.ts`).
   */
  startUrl(way: string, back: string, { challenge }: SignInAsked): string {
    const query = new URLSearchParams({
      provider: way,
      redirect_to: back,
      code_challenge: challenge,
      code_challenge_method: 's256',
      prompt: 'select_account',
    });
    return `${this.#auth.browser}/authorize?${query.toString()}`;
  }

  /** The session for the code; the server's reason when it refuses it. */
  async exchange({ code }: SignInAnswer, { verifier }: SignInProof): Promise<Exchanged> {
    const answer = await this.#call({
      method: 'POST',
      path: '/token?grant_type=pkce',
      sent: { auth_code: code, code_verifier: verifier },
    });
    if (answer.status === 200) return { ok: true, session: sessionOf(answer) };
    if (!isRefusal(answer)) throw new HttpStatusError(answer.status, '/token');
    return { ok: false, reason: reasonOf(answer) ?? `The sign-in server refused the code (${String(answer.status)})` };
  }

  /** The person whose access token this is; null when the server refuses it. */
  async person(access: string): Promise<SignedIn | null> {
    const answer = await this.#call({ method: 'GET', path: '/user', access });
    if (isSessionRefused(answer)) return null;
    if (answer.status !== 200) throw new HttpStatusError(answer.status, '/user');
    return personOf(USER.parse(jsonOf(answer)));
  }

  /** A new session for the refresh token; null when the server refuses it. */
  async renew(refresh: string): Promise<Session | null> {
    const answer = await this.#call({
      method: 'POST',
      path: '/token?grant_type=refresh_token',
      sent: { refresh_token: refresh },
    });
    if (isSessionRefused(answer)) return null;
    if (answer.status !== 200) throw new HttpStatusError(answer.status, '/token');
    return sessionOf(answer);
  }

  /** End this session at the server; one it no longer knows is already ended. */
  async end(access: string): Promise<void> {
    const answer = await this.#call({ method: 'POST', path: '/logout?scope=local', access });
    if (answer.status !== 204 && !isSessionRefused(answer)) throw new HttpStatusError(answer.status, '/logout');
  }

  /** One call to the server, with its key and, when given, the person's access token. */
  #call(call: Call): Promise<HttpAnswer> {
    const headers: Record<string, string> = { apikey: this.#auth.key, Accept: 'application/json' };
    if (call.access !== undefined) headers['Authorization'] = `Bearer ${call.access}`;
    if (call.sent !== undefined) headers['Content-Type'] = 'application/json';
    const body = call.sent === undefined ? {} : { body: JSON.stringify(call.sent) };
    return this.#send({
      method: call.method,
      url: `${this.#auth.server}${call.path}`,
      headers,
      timeout: TIMEOUT,
      ...body,
    });
  }
}
