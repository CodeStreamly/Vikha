// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * HTTP for the adapters: one request shape, `fetch` behind it, and retries for temporary failures.
 *
 * @remarks
 * A short hiccup of Jira or the calendar must not cost a whole refresh, so a request that fails for a temporary
 * reason is sent again after a wait. A definite answer (401, 403, 400, 404, 500) is not retried: the server has
 * spoken, waiting only delays the real error.
 */

/** Seconds before a call to Jira, Confluence or the calendar is given up. */
export const HTTP_TIMEOUT = 30;

/** Seconds to wait before each repeat; the request is tried 1 + 3 times. */
export const RETRY_WAITS = [10, 30, 60] as const;

/** Rate limit and gateway hiccups; 500 is a real fault and surfaces at once. */
const RETRY_STATUS = new Set([429, 502, 503, 504]);

/** The longest wait accepted from a server's Retry-After header, in seconds. */
export const MAX_RETRY_AFTER = 120;

/** A request. */
export interface HttpRequest {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  /** Seconds before it is given up. */
  readonly timeout: number;
}

/** An answer, read whole. */
export interface HttpAnswer {
  readonly status: number;
  /** A header's value, or null. */
  header(name: string): string | null;
  readonly text: string;
}

/** Sends a request: `fetch` in the running server, a fake in tests. */
export type Send = (request: HttpRequest) => Promise<HttpAnswer>;

/** The longest answer read, unpacked, in megabytes. */
const LONGEST = 32;

/** A failure that asking again does not mend: the request is not sent a second time. */
export abstract class FinalError extends Error {}

/** An answer longer than Vikha reads of one. */
export class LongAnswerError extends FinalError {
  override readonly name = 'LongAnswerError';
}

/** An answer that is an error, 400 or above. */
export class HttpStatusError extends Error {
  override readonly name = 'HttpStatusError';
  readonly status: number;

  /** The error of this status, from this server or its part. */
  constructor(status: number, from: string) {
    super(`HTTP ${String(status)} for ${from}`);
    this.status = status;
  }
}

/** What a sender hands `fetch` with the URL. */
interface FetchInit {
  readonly method: HttpRequest['method'];
  readonly headers: Record<string, string>;
  readonly redirect: 'follow' | 'error';
  readonly signal: AbortSignal;
  readonly body: string | null;
}

/** What a sender reads of `fetch`'s answer. */
interface FetchedAnswer {
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  readonly body: AsyncIterable<Uint8Array> | null;
}

/** `fetch`: the runtime's own, or one with a connection of its own (the tracker's: `publicAddress.ts`). */
export type Fetcher = (url: string, init: FetchInit) => Promise<FetchedAnswer>;

/**
 * The text of an answer's body, read part by part and no further than the longest one read.
 *
 * @security whoever answers - an answer of any length costs the memory of one of {@link LONGEST} megabytes, unpacked
 * @throws LongAnswerError when it goes on past that.
 */
async function textOf(parts: FetchedAnswer['body']): Promise<string> {
  const decoder = new TextDecoder();
  let [text, size] = ['', 0];
  for await (const part of parts ?? []) {
    size += part.byteLength;
    if (size > LONGEST * 1024 * 1024) {
      throw new LongAnswerError(`The answer is longer than the ${String(LONGEST)} MB read of one`);
    }
    text += decoder.decode(part, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * A sender with `fetch`, its answer read whole: `follow` goes where a redirect sends it, `error` fails on one (the
 * tracker, whose address a person sets: `publicAddress.ts`).
 */
export function fetchSendWith(redirect: 'follow' | 'error', fetcher: Fetcher = fetch): Send {
  return async (request) => {
    const init: FetchInit = {
      method: request.method,
      headers: { ...request.headers },
      redirect,
      signal: AbortSignal.timeout(request.timeout * 1000),
      body: request.body ?? null,
    };
    const response = await fetcher(request.url, init);
    const text = await textOf(response.body);
    return { status: response.status, header: (name) => response.headers.get(name), text };
  };
}

/** A request sent with `fetch`, its answer read whole, redirects followed. */
export const fetchSend: Send = fetchSendWith('follow');

/**
 * The answer's text.
 *
 * @throws HttpStatusError when its status is 400 or above, naming the server only: a path or a query may be private.
 */
export function body(answer: HttpAnswer, url: string): string {
  if (answer.status >= 400) throw new HttpStatusError(answer.status, new URL(url).origin);
  return answer.text;
}

/** How the retries wait, no longer than until the signal when one is given, and where they say so; replaced in tests. */
export interface Waiting {
  sleep(seconds: number, signal?: AbortSignal): Promise<void>;
  say(line: string): void;
}

/** Wait this many seconds, or until the signal, which whoever waited then asks about. */
function waited(seconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const over = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', over);
      resolve();
    };
    const timer = setTimeout(over, seconds * 1000);
    if (signal?.aborted === true) over();
    else signal?.addEventListener('abort', over);
  });
}

/** Real waits, said on stderr. */
export const REAL_WAITING: Waiting = {
  sleep: waited,
  say: (line) => process.stderr.write(`${line}\n`),
};

/** The seconds a Retry-After header asks for, capped; null when absent or not a number of seconds. */
function retryAfter(answer: HttpAnswer): number | null {
  const value = (answer.header('Retry-After') ?? '').trim();
  return /^\d+$/u.test(value) ? Math.min(Number(value), MAX_RETRY_AFTER) : null;
}

/** Whether a failure to send surely did not reach the server: anything but a timeout. */
function neverSent(error: unknown): boolean {
  return !(error instanceof Error && error.name === 'TimeoutError');
}

/** One try: the answer, or the error sending it threw. */
type Tried = { readonly answer: HttpAnswer } | { readonly error: unknown };

/** Send once, keeping an error instead of throwing it. */
async function attempt(send: () => Promise<HttpAnswer>): Promise<Tried> {
  try {
    return { answer: await send() };
  } catch (error: unknown) {
    return { error };
  }
}

/** Whether a failed try is worth another: not after a final failure, and one that does harm only when it never left. */
function isWorthAnother(error: unknown, safe: boolean): boolean {
  return !(error instanceof FinalError) && (safe || neverSent(error));
}

/** The seconds to wait before trying again, or null when this try is final. */
function delayAfter(tried: Tried, wait: number, safe: boolean): number | null {
  if ('error' in tried) return isWorthAnother(tried.error, safe) ? wait : null;
  const status = tried.answer.status;
  if (!RETRY_STATUS.has(status) || (!safe && status !== 429)) return null;
  return retryAfter(tried.answer) ?? wait;
}

/** What failed, as the line about the retry names it. */
function failure(tried: Tried): string {
  if ('error' in tried) return tried.error instanceof Error ? tried.error.name : 'Error';
  return `HTTP ${String(tried.answer.status)}`;
}

/** The answer of a final try, or its error thrown. */
function lastAnswer(tried: Tried): HttpAnswer {
  if ('error' in tried) throw tried.error;
  return tried.answer;
}

/** Options of the retries. */
interface Retrying {
  /** Repeating the request cannot do harm (a read); a post repeats only what surely did not take effect. */
  readonly safe?: boolean;
  readonly waiting?: Waiting | undefined;
  /** Once given, nothing more is sent and no wait goes on; a request under way is waited for. */
  readonly signal?: AbortSignal | undefined;
}

/**
 * Send the request; on a temporary failure wait and send it again, up to `RETRY_WAITS.length` times.
 *
 * @remarks
 * The last answer or error is returned or thrown as is, so callers keep their own error handling.
 * @throws the signal's reason once it is given.
 */
export async function withRetries(
  send: () => Promise<HttpAnswer>,
  what: string,
  options: Retrying = {},
): Promise<HttpAnswer> {
  const { safe: isSafe = true, waiting = REAL_WAITING, signal } = options;
  for (const wait of RETRY_WAITS) {
    signal?.throwIfAborted();
    const tried = await attempt(send);
    const delay = delayAfter(tried, wait, isSafe);
    if (delay === null) return lastAnswer(tried);
    waiting.say(`${what}: ${failure(tried)}, trying again in ${String(delay)}s`);
    await waiting.sleep(delay, signal);
  }
  signal?.throwIfAborted();
  return send();
}
