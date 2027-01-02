// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How every answer goes out: JSON (or a page file) with its length, no caching, and the request's id; one log line
 * per answer; foreign hosts refused.
 *
 * @remarks
 * Every request must name one of the allowed hosts in its Host header (and, when it writes, in its Origin header if
 * it sends one), else it gets 403: a page on another site cannot reach the server through a DNS name it points at
 * 127.0.0.1 (DNS rebinding) nor make the browser write here (cross-site requests).
 */
import type { Context, MiddlewareHandler } from 'hono';
import { LostAnswerError, StoreAwayError } from '../application/ports.ts';
import type { SignInService } from '../application/signIn.ts';
import type { Session, SignedIn, Standing } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import type { Addressed } from '../application/workspacePorts.ts';
import type { CopyHosts, Place } from '../domain/copyHosts.ts';
import type { Rights } from '../domain/rights.ts';
import type { Services } from './services.ts';
import { requestId } from './bodies.ts';
import { logLine } from './log.ts';
import { holdsUnkept, UNKEPT } from './keptText.ts';

/** Where a person is, seen from one workspace: in it, in another of the copy's, or in none. */
export type Whereabouts = 'here' | 'elsewhere' | 'nowhere';

/** What the rights guard answers a request it refuses: why, and the kind the page knows it by, where there is one. */
export interface Refused {
  readonly error: string;
  readonly kind?: 'elsewhere';
}

/**
 * What the routes keep about a request: its id, the second it came at, the copy's sign-in as it stood when the request came (null: none), the
 * person its session names once the guard checked it, the browser's
 * sign-in it came through (null: the lone session, `loneSession.ts`) and the workspace it asks for, the services of the workspace
 * it is served from, the person's rights there.
 *
 * @remarks
 * Where workspaces have host names (#385): where the request came (`places.ts`), the workspace at that address, the
 * cookies the copy reads (`wideCookies.ts`), the sign-in found for that workspace with where its person is
 * (`addressedPerson.ts`).
 */
export interface Bound {
  Variables: {
    requestId: string;
    now?: number;
    /** Whose the lone session is, once the sign-in server was asked; null: nobody's. */
    lone?: Standing | null;
    isLocalCopy?: boolean;
    /** Whether the request passed the copy's lock with no login, as an AI client's own do (`lock.ts`). */
    isPastLock?: boolean;
    signIn?: SignInService | null;
    signedIn?: SignedIn;
    renewed?: Session | null;
    signedInBy?: KeptSignIn | null;
    asked?: string | null;
    services?: Services;
    rights?: Rights;
    /** Judges the request again after a wait: why it is refused, null when it is not, its rights kept anew. */
    judgeAgain?: () => Promise<Refused | null>;
    place?: Place | null;
    at?: Addressed;
    cookies?: string;
    chosen?: { readonly by: KeptSignIn; readonly asked: string; readonly where: Whereabouts };
    /** Whether the person may make the copy's first workspace and no other (`makingWorkspaces.ts`). */
    makesFirst?: boolean;
    /** The cookies' lines left for the answer (`passedOn.ts`). */
    passed?: readonly string[];
  };
}

/** A request's context as the routes see it: its path is any route's. */
export type Ctx = Context<Bound, string>;

/** What a guard keeps about a request for the routes after it. */
type Kept = 'now' | 'signedIn' | 'rights' | 'judgeAgain' | 'services';

/**
 * What the guard kept about the request under this name.
 *
 * @throws Error naming the guard when the route was added before it: a route that reads it comes after it.
 */
export function keptBy<K extends Kept>(c: Ctx, name: K, guard: string): NonNullable<Bound['Variables'][K]> {
  const kept = c.get(name);
  if (kept === undefined) throw new Error(`${c.req.path} is not behind ${guard}`);
  return kept;
}

/** The methods the server answers; any other is 501. */
const METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE']);

/** The request's raw path, not decoded, without its query. */
export function pathOf(c: Ctx): string {
  return new URL(c.req.url).pathname;
}

/** The fields of the request's log lines and reports. */
export function requestFields(c: Ctx): Record<string, string> {
  return { request_id: c.get('requestId'), method: c.req.method, path: pathOf(c) };
}

/** What an answer carries: its bytes or text, and their type. */
interface Content {
  readonly body: string | Uint8Array;
  readonly type: string;
}

/** An answer with this content, its length, no caching, and the request's id. */
export function sent(c: Ctx, status: number, content: Content): Response {
  const bytes = typeof content.body === 'string' ? new TextEncoder().encode(content.body) : content.body;
  const headers = {
    'Content-Type': content.type,
    'Content-Length': String(bytes.byteLength),
    'Cache-Control': 'no-store',
    'X-Request-Id': c.get('requestId'),
  };
  return new Response(bytes, { status, headers });
}

/** A JSON answer. */
export function json(c: Ctx, status: number, value: unknown): Response {
  return sent(c, status, { body: JSON.stringify(value), type: 'application/json; charset=utf-8' });
}

/** The host name of a Host or Origin header's value, lower case; empty when it names none. */
export function hostOf(value: string | undefined): string {
  const url = value?.includes('://') === false ? `http://${value}` : value;
  return url === undefined || !URL.canParse(url) ? '' : new URL(url).hostname.toLowerCase();
}

/** The host names a copy is reached on over plain HTTP: this machine only. */
const PLAIN = new Set(['127.0.0.1', 'localhost']);

/** The copy's address as the request reached it: `https://vikha.acme.example`, `http://127.0.0.1:63200`. */
export function siteOrigin(c: Ctx): string {
  const { host, hostname } = new URL(c.req.url);
  return `${PLAIN.has(hostname) ? 'http' : 'https'}://${host}`;
}

/** Whether the request comes from a host the server answers. */
function allowed(c: Ctx, hosts: Pick<CopyHosts, 'has'>): boolean {
  const origin = c.req.header('Origin');
  const isForeign = c.req.method !== 'GET' && origin !== undefined && !hosts.has(hostOf(origin));
  return hosts.has(hostOf(c.req.header('Host'))) && !isForeign;
}

/** The request's id, the methods answered, the hosts allowed, and one log line per answer (none for /health). */
export function answering(hosts: Pick<CopyHosts, 'has'>): MiddlewareHandler<Bound> {
  return async (c, next) => {
    c.set('requestId', requestId(c.req.header('X-Request-Id')));
    if (!METHODS.has(c.req.method)) {
      c.res = json(c, 501, { error: `Unsupported method ('${c.req.method}')` });
    } else if (allowed(c, hosts)) await next();
    else c.res = json(c, 403, { error: 'This server answers only on this machine' });
    if (pathOf(c) !== '/health') {
      const status = String(c.res.status);
      const size = c.res.headers.get('Content-Length') ?? '-';
      logLine('info', `answered ${status}, ${size} bytes`, { ...requestFields(c), status });
    }
  };
}

/** The request's JSON body as text; null when there is none, it is not JSON or it is larger than the limit. */
async function bodyOf(c: Ctx, limit: number): Promise<string | null> {
  const declared = c.req.header('Content-Length') ?? '0';
  const length = /^\d+$/u.test(declared) ? Number(declared) : 0;
  const isJson = (c.req.header('Content-Type') ?? '').startsWith('application/json');
  if (!isJson || length <= 0 || length > limit) return null;
  return c.req.text();
}

/** The answer when the body is missing or too large. */
function noBody(c: Ctx, limit: number): Response {
  return json(c, 400, { error: `a JSON body of at most ${String(limit / 1024)} KB is expected` });
}

/**
 * What `use` answers for the request's JSON body, or 400 when there is none, it is larger than the limit or it holds
 * the character the database keeps nowhere; 403 when the rights its sender has once the body has come refuse it.
 *
 * @security a body that takes its time - what it asks is done by the rights held once it has come, which the rights
 *   guard judges again (`rights.ts`); a route before that guard has none to judge
 */
export async function withBody(
  c: Ctx,
  limit: number,
  use: (text: string) => Response | Promise<Response>,
): Promise<Response> {
  const text = await bodyOf(c, limit);
  if (text === null) return noBody(c, limit);
  if (holdsUnkept(text)) return json(c, 400, { error: UNKEPT });
  const refused = (await c.get('judgeAgain')?.()) ?? null;
  return refused === null ? use(text) : json(c, 403, refused);
}

/** What failed: the error, the status it is answered with, and the readable message. */
interface Failure {
  readonly error: unknown;
  readonly status: number;
  readonly message: string;
  /** What to do after it where the same request is never answered again: `. Ask for a new link`. */
  readonly after?: string;
}

/** The answer to what nobody expected. */
export const UNEXPECTED = 'Something went wrong on the server';

/** What is said while the database is away for a moment, or too busy to answer in time. */
const AWAY = "Vikha's database did not answer in time";

/** What to do then, where the same request may be sent again. */
const TRY_AGAIN = ': try again in a minute';

/** What is said of a save whose answer was lost: the page's own words for one (`web/src/infrastructure/httpOwnTasks.ts`). */
const NOT_KNOWN = 'no answer from the server, so it is not known whether it was kept';

/** The seconds after which a request is worth sending again. */
const AGAIN = '60';

/** The failure as it is told: one of the database in its own words, any other as it is given, and what to do after it. */
export function toldAs({ error, status, message, after }: Failure): Pick<Failure, 'status' | 'message'> {
  if (error instanceof StoreAwayError) return { status: 503, message: `${AWAY}${after ?? TRY_AGAIN}` };
  if (error instanceof LostAnswerError) return { status: 500, message: `${NOT_KNOWN}${after ?? ''}` };
  return { status, message: `${message}${after ?? ''}` };
}

/**
 * Report the error, log it and answer with a readable message and the request id as its code.
 *
 * @remarks
 * A database that is away for a moment is never the failure given but a 503 that says when to try again
 * (RFC 9110, 15.6.4), whatever was asked for, but to what is never answered again: that says what to do instead. A save
 * that may have been kept says neither.
 */
export function failed(c: Ctx, services: Pick<Services, 'reporter'>, failure: Failure): Response {
  const fields = requestFields(c);
  services.reporter.report(failure.error, fields);
  const { status, message } = toldAs(failure);
  const name = failure.error instanceof Error ? failure.error.constructor.name : 'Error';
  logLine('error', `${name} answered ${String(status)}`, fields);
  const code = c.get('requestId');
  if (!(failure.error instanceof StoreAwayError)) return json(c, status, { error: message, code });
  const answer = json(c, status, { error: message, code, reason: 'database-away' });
  if (failure.after === undefined) answer.headers.set('Retry-After', AGAIN);
  return answer;
}
