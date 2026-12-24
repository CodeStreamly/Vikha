// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The lists of the Google Calendar API, a page at a time, each asked for with the token the one before it gave. */
import { z } from 'zod';
import { body, type Send } from '../http.ts';
import { parsed } from '../parse.ts';

/** Seconds a page is waited for. */
const TIMEOUT = 20;

/** Where a list is read: its address with its parameters, whose access it is read with, and the sender. */
interface Listed {
  readonly url: string;
  readonly params: Readonly<Record<string, string>>;
  readonly token: { access(): Promise<string> };
  readonly send: Send;
}

/** Every item of the list, over every page. */
export async function everyItem<T>({ url, params, token, send }: Listed, item: z.ZodType<T>): Promise<T[]> {
  const page = z.object({ items: z.array(item).default([]), nextPageToken: z.string().nullable().optional() });
  const found: T[] = [];
  let next = '';
  do {
    const query = new URLSearchParams({ ...params, ...(next === '' ? {} : { pageToken: next }) });
    const at = `${url}?${query.toString()}`;
    const headers = { Authorization: `Bearer ${await token.access()}` };
    const { items, nextPageToken } = parsed(
      page,
      body(await send({ method: 'GET', url: at, headers, timeout: TIMEOUT }), at),
    );
    found.push(...items);
    next = nextPageToken ?? '';
  } while (next !== '');
  return found;
}
