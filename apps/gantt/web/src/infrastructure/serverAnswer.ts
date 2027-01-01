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
import { NameTakenError, StepGoneError, TrackerTakenError, type NameHolder } from '../application/projects.ts';
import { ConflictError, NotConnectedError, ServerFailureError } from '../application/ports.ts';

/** What fetch's response gives this module. */
export interface Reply {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}

/**
 * The fetch an adapter is given: the methods it uses, the headers, a JSON body when there is one, and what aborts the
 * request when the person may take it back.
 */
export type Fetch<M extends string> = (
  input: string,
  init: { method: M; headers: Record<string, string>; body?: string; signal?: AbortSignal },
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

/** The projects a value chooses, every one or by their ids or keys; null when it chooses none so. */
export function projectsOf(value: unknown): 'all' | string[] | null {
  return value === 'all' ? value : everyOf(value, (id) => (typeof id === 'string' ? id : null));
}

/** The status of a save over a version no longer kept. */
const CONFLICT = 409;

/** The statuses of a person not signed in, and of one who may not do this. */
const NO_ACCESS = new Set([401, 403]);

function isObject<A>(value: unknown): value is Partial<A> {
  return typeof value === 'object' && value !== null;
}

/** A 409's error: no task source connected, or a tracker's project taken, when the server says so; else a record changed. */
function refusal(reason: string, body: unknown): Error {
  if (textOf(body, 'kind') === 'jira-taken') return new TrackerTakenError(reason, textOf(body, 'holder'));
  const named = isObject<{ reason: unknown }>(body) ? body.reason : undefined;
  return named === 'not-connected' ? new NotConnectedError(reason) : new ConflictError(reason);
}

/** The project a refusal says holds the name; null when it tells of none. */
function holderOf(value: unknown): NameHolder | null {
  const name = textOf(value, 'name');
  return name === null ? null : { name, former: fieldOf(value, 'former') === true };
}

/** The error of a refusal of what a project is called that the body names the kind of; null for any other. */
function namingRefusal(reason: string, body: unknown): Error | null {
  const [kind, name] = [textOf(body, 'kind'), textOf(body, 'name')];
  if (kind === 'step-gone') return new StepGoneError(reason);
  return kind === 'name-taken' && name !== null
    ? new NameTakenError(reason, name, holderOf(fieldOf(body, 'holder')))
    : null;
}

/** A failure's error: with the server's request code when the body names one as text, else with why the body was unreadable. */
function failure(reason: string, body: unknown): Error {
  const code = textOf(body, 'code');
  if (code !== null) return new ServerFailureError(reason, code, textOf(body, 'reason'));
  return namingRefusal(reason, body) ?? new Error(reason, { cause: fieldOf(body, 'unreadable') });
}

/** The status of an answer at an address that is no workspace's, which every other thing not found shares. */
const NOT_FOUND = 404;

/** Whether the answer says that no workspace has the address asked at. */
export function isNowhere(status: number, body: unknown): boolean {
  return status === NOT_FOUND && fieldOf(body, 'reason') === 'no-workspace';
}

/** The answer's body, or why it could not be read, which holds none of an answer's fields. */
export function bodyOf(reply: Reply): Promise<unknown> {
  return reply.json().catch((unreadable: unknown) => ({ unreadable }));
}

/**
 * Why a reply with this status and body is no answer: the server's reason, or the status when it gave none.
 *
 * @remarks
 * A 409 is a {@link NotConnectedError} when no task source is connected, a {@link TrackerTakenError} when a project of
 * the tracker is taken, else a {@link ConflictError}: the record changed
 * since the page read it; a 401 or a 403 is a {@link NoAccessError}. A failure whose body names its request code is a
 * {@link ServerFailureError} holding it and the kind of the failure when the body names one (`database-away`); a name another project holds is a {@link NameTakenError}, a step the history does
 * not have a {@link StepGoneError}.
 */
export function failureOf(status: number, body: unknown): Error {
  const reason = textOf(body, 'error') ?? `HTTP ${String(status)}`;
  if (status === CONFLICT) return refusal(reason, body);
  return NO_ACCESS.has(status) ? new NoAccessError(reason) : failure(reason, body);
}

/** The answer, when the request succeeded and `complete` accepts it; otherwise rejects as `refusalOf` says. */
export async function answered<A extends { error?: string }>(
  reply: Reply,
  complete: (answer: Partial<A>) => answer is A,
  refusalOf = failureOf,
): Promise<A> {
  const body = await bodyOf(reply);
  const answer: Partial<A> = isObject<A>(body) ? body : {};
  if (!reply.ok || !complete(answer)) throw refusalOf(reply.status, body);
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
export function listUnder(body: unknown, key: string): readonly unknown[] | null {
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
