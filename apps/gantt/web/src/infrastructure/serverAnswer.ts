// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the local server's JSON answers: the answer when it is complete, else a rejection naming the reason.
 *
 * @remarks
 * The reason is the server's `error`, or the HTTP status when it gave none or its body is not JSON; an unexpected failure
 * also carries the server's `code`, its request id. Every HTTP adapter of the page reads its answers here.
 */

import { NoAccessError } from '../application/noAccess.ts';
import { ConflictError, NotConnectedError, ServerFailureError } from '../application/ports.ts';

/** What fetch's response gives this module. */
export interface Reply {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}

/** The fetch an adapter is given: the methods it uses, the headers, a JSON body when there is one. */
export type Fetch<M extends string> = (
  input: string,
  init: { method: M; headers: Record<string, string>; body?: string },
) => Promise<Reply>;

/** A request to the local server that sends nothing and asks for JSON back. */
export function readRequest<M extends string>(method: M): { method: M; headers: Record<string, string> } {
  return { method, headers: { Accept: 'application/json' } };
}

/** A JSON request to the local server: the method, the headers and the body as text. */
export function jsonRequest<M extends string>(
  method: M,
  body: unknown,
): { method: M; headers: Record<string, string>; body: string } {
  return {
    method,
    headers: { ...readRequest(method).headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/** A property of an answer's object, or undefined when the answer is no object or lacks it. */
export const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;

/** The text a value holds under the key, or null when it is missing or not a text. */
export function textOf(value: unknown, key: string): string | null {
  const text = fieldOf(value, key);
  return typeof text === 'string' ? text : null;
}

/** Whether a value is text or null, as an address, a member id and a photo are. */
export const isTextOrNull = (value: unknown): value is string | null => typeof value === 'string' || value === null;

/** A value's id and name, when it has both as text; null when not. */
export function namedOf(value: unknown): { id: string; name: string } | null {
  const [id, name] = [fieldOf(value, 'id'), fieldOf(value, 'name')];
  return typeof id === 'string' && typeof name === 'string' ? { id, name } : null;
}

/** The one of these a value is; null when it is none. */
export function oneOf<T extends string>(known: readonly T[], value: unknown): T | null {
  return known.find((one) => one === value) ?? null;
}

/** Every item a value lists, each as `read` takes it; null when it is no list or one item is not taken. */
export function everyOf<T>(value: unknown, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const listed: readonly unknown[] = value;
  const items = listed.flatMap((item) => read(item) ?? []);
  return items.length === listed.length ? items : null;
}

/** The status of a save over a version no longer kept. */
const CONFLICT = 409;

/** The statuses of a person not signed in, and of one who may not do this. */
const NO_ACCESS = new Set([401, 403]);

function isObject<A>(value: unknown): value is Partial<A> {
  return typeof value === 'object' && value !== null;
}

/** A 409's error: no task source connected when the server names that reason, else a record changed meanwhile. */
function refusal(reason: string, body: unknown): Error {
  const named = isObject<{ reason: unknown }>(body) ? body.reason : undefined;
  return named === 'not-connected' ? new NotConnectedError(reason) : new ConflictError(reason);
}

/** A failure's error: with the server's request code when the body names one as text, else a plain Error. */
function failure(reason: string, body: unknown): Error {
  const code = fieldOf(body, 'code');
  return typeof code === 'string' ? new ServerFailureError(reason, code) : new Error(reason);
}

/**
 * The answer, when the request succeeded and `complete` accepts it; otherwise rejects with the reason.
 *
 * @remarks
 * A 409 rejects with a {@link NotConnectedError} when no task source is connected, else with a
 * {@link ConflictError}: the record changed since the page read it; a 401 or a 403 with a {@link NoAccessError}. A failure whose body names its request code
 * rejects with a {@link ServerFailureError} holding it.
 */
export async function answered<A extends { error?: string }>(
  reply: Reply,
  complete: (answer: Partial<A>) => answer is A,
): Promise<A> {
  const body: unknown = await reply.json().catch((unreadable: unknown) => ({ unreadable }));
  const answer: Partial<A> = isObject<A>(body) ? body : {};
  const reason = answer.error ?? `HTTP ${String(reply.status)}`;
  if (reply.status === CONFLICT) throw refusal(reason, body);
  if (NO_ACCESS.has(reply.status)) throw new NoAccessError(reason);
  if (!reply.ok || !complete(answer)) {
    throw failure(reason, body);
  }
  return answer;
}

/** What tells an answer complete: that it says something under this key. */
export function holds<A>(key: keyof A): (answer: Partial<A>) => answer is A {
  return (answer): answer is A => answer[key] !== undefined;
}

/** An answer that lists items, with the server's reason when it refused. */
interface Listing {
  error?: string;
}

/** The values a body lists under the key, or null when there is no list there. */
function listUnder(body: unknown, key: string): readonly unknown[] | null {
  const listed = fieldOf(body, key);
  return Array.isArray(listed) ? listed : null;
}

/**
 * The items a reply lists under the key, each as `read` takes it.
 *
 * @throws An Error with the server's reason, or the status, when the reply fails or lists an item `read` cannot take.
 */
export async function listedIn<T>(reply: Reply, key: string, read: (value: unknown) => T | null): Promise<T[]> {
  let items: T[] = [];
  const isReadable = (answer: Partial<Listing>): answer is Listing => {
    const listed = listUnder(answer, key);
    if (listed === null) return false;
    items = listed.flatMap((value) => read(value) ?? []);
    return items.length === listed.length;
  };
  await answered(reply, isReadable);
  return items;
}

/** POST a name to this path, as entering and the workspace's delete send it: the server's reply. */
export function postName(fetchFn: Fetch<'POST'>, path: string, name: string): Promise<Reply> {
  return fetchFn(path, jsonRequest('POST', { name }));
}
