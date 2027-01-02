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
  /** A list is a name said once for each of its values. */
  readonly params?: Readonly<Record<string, string | number | readonly string[]>>;
  /** What a retry line names it; `Jira <path>` when absent. */
  readonly what?: string;
  /** A JSON document to POST (a read all the same: Jira's search); a GET when absent. */
  readonly post?: unknown;
}

/** Reads a path of a site: with retries at a pull, once where a person waits for the answer. */
export type ReadSite = (read: Read) => Promise<string>;

/** The URL of a read, its query values encoded. */
function urlOf(account: Atlassian, read: Read): string {
  const pairs = Object.entries(read.params ?? {}).flatMap(([key, value]) =>
    (typeof value === 'object' ? value : [String(value)]).map((one): [string, string] => [key, one]),
  );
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

/** Send a read once, for a person who waits; the answer's text, or an error for an error answer. */
export async function readOnce(account: Atlassian, read: Read): Promise<string> {
  const request = requestOf(account, read);
  return body(await account.send(request), request.url);
}

/**
 * Send a read, retried on a temporary failure until the signal, when one is given; the answer's text, or an error for an
 * error answer.
 */
export async function readText(account: Atlassian, read: Read, signal?: AbortSignal): Promise<string> {
  const request = requestOf(account, read);
  const retrying = { waiting: account.waiting, signal };
  const answer = await withRetries(() => account.send(request), read.what ?? `Jira ${read.path}`, retrying);
  return body(answer, request.url);
}

/** One page of a list Jira answers in pages: its rows, and whether it is the last, given how many are held. */
export interface Page<Row> {
  readonly rows: readonly Row[];
  readonly last: (held: number) => boolean;
}

/** The most pages read of one list: a million tasks of a search, 500 a page. */
export const LIST_PAGES = 2000;

/** The most characters of the answers one task, or one search, is put together from. */
const MOST_READ = 256 * 1024 * 1024;

/** A list that goes on past the pages Vikha reads of it. */
export class EndlessListError extends Error {
  override readonly name = 'EndlessListError';

  /** The error, in the words of every list. */
  constructor() {
    super('The list goes on past the pages read of it');
  }
}

/**
 * This way of reading, for one thing put together from many answers.
 *
 * @security the site a workspace names - what it answers without end is given up on before it fills the memory
 * @throws EndlessListError, from the read that goes past the most characters of them all.
 */
export function boundedRead(read: ReadSite): ReadSite {
  let left = MOST_READ;
  return async (asked) => {
    const text = await read(asked);
    left -= text.length;
    if (left < 0) throw new EndlessListError();
    return text;
  };
}

/**
 * Every row of a list read page by page from the row it starts at, until the last or an empty page.
 *
 * @throws EndlessListError when the list goes on after `most` pages.
 */
export async function everyPage<Row>(read: (startAt: number) => Promise<Page<Row>>, most = LIST_PAGES): Promise<Row[]> {
  const rows: Row[] = [];
  for (let pages = 1; pages <= most; pages += 1) {
    const page = await read(rows.length);
    rows.push(...page.rows);
    if (page.rows.length === 0 || page.last(rows.length)) return rows;
  }
  throw new EndlessListError();
}
