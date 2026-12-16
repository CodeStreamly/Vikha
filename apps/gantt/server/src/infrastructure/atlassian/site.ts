// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Atlassian account both Jira and Confluence are read with, and a read of either with retries.
 *
 * @remarks
 * One account (email and API token) given by the composition root, never read from the repository. Nothing here
 * writes to Jira or Confluence.
 */
import { body, HTTP_TIMEOUT, withRetries, type HttpRequest, type Send, type Waiting } from '../http.ts';

/** The site and the account, and how requests are sent. */
export interface Atlassian {
  /** `https://example.atlassian.net`, no slash at the end. */
  readonly site: string;
  readonly email: string;
  readonly token: string;
  readonly send: Send;
  /** How retries wait; real waits when absent. */
  readonly waiting?: Waiting;
}

/** The headers of every request: signed in, JSON asked for. */
export function headersOf(account: Atlassian): Record<string, string> {
  const basic = Buffer.from(`${account.email}:${account.token}`).toString('base64');
  return { Authorization: `Basic ${basic}`, Accept: 'application/json' };
}

/** A read of a path: its query, and what a retry line names it. */
interface Read {
  readonly path: string;
  readonly params?: Readonly<Record<string, string | number>>;
  /** What a retry line names it; `Jira <path>` when absent. */
  readonly what?: string;
  /** A JSON document to POST (a read all the same: Jira's search); a GET when absent. */
  readonly post?: unknown;
}

/** The URL of a read, its query values encoded. */
function urlOf(account: Atlassian, read: Read): string {
  const pairs = Object.entries(read.params ?? {}).map(([key, value]): [string, string] => [key, String(value)]);
  const query = new URLSearchParams(pairs).toString();
  return `${account.site}${read.path}${query === '' ? '' : `?${query}`}`;
}

/** The request of a read. */
function requestOf(account: Atlassian, read: Read): HttpRequest {
  const url = urlOf(account, read);
  if (read.post === undefined) return { method: 'GET', url, headers: headersOf(account), timeout: HTTP_TIMEOUT };
  const headers = { ...headersOf(account), 'Content-Type': 'application/json' };
  return { method: 'POST', url, headers, body: JSON.stringify(read.post), timeout: HTTP_TIMEOUT };
}

/** Send a read, retried on a temporary failure; the answer's text, or an error for an error answer. */
export async function readText(account: Atlassian, read: Read): Promise<string> {
  const request = requestOf(account, read);
  const retrying = account.waiting === undefined ? {} : { waiting: account.waiting };
  const answer = await withRetries(() => account.send(request), read.what ?? `Jira ${read.path}`, retrying);
  return body(answer, request.url);
}
