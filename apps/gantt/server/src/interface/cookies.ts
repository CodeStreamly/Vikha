// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The cookies the server keeps a person by: written closed to the page's scripts, read back from a request. */
import type { Ctx } from './answering.ts';

/** A Set-Cookie line: closed to the page's scripts, sent only over https and on top-level navigation. */
export function cookie(
  name: string,
  value: string,
  scope: { readonly path: string; readonly seconds: number },
): string {
  return `${name}=${value}; Path=${scope.path}; Max-Age=${String(scope.seconds)}; HttpOnly; Secure; SameSite=Lax`;
}

/** The value of the cookie of this name in a Cookie header; undefined when it holds none. */
export function cookieIn(header: string, name: string): string | undefined {
  const pair = header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

/** The request's cookies as the copy reads them (`wideCookies.ts`); empty when it sends none. */
export function sentCookies(c: Ctx): string {
  return c.get('cookies') ?? c.req.header('Cookie') ?? '';
}

/** The value of the request's cookie of this name; undefined when it sends none. */
export function cookieOf(c: Ctx, name: string): string | undefined {
  return cookieIn(sentCookies(c), name);
}

/**
 * The Cookie header the browser sends after this answer: each cookie set before the ones it sent, so of two with one
 * name the first is the one it keeps, and one dropped is there with no value.
 */
export function cookiesAfter(c: Ctx): string {
  const set = c.res.headers.getSetCookie().map((line) => line.slice(0, line.indexOf(';')));
  return [...set, sentCookies(c)].join('; ');
}

/** A cookie's value read as JSON, or why it is not. */
type Read = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: unknown };

/** The cookie's value, base64url, read as JSON, or why it is not JSON. */
export function jsonIn(value: string): Read {
  try {
    const read: unknown = JSON.parse(Buffer.from(value, 'base64url').toString());
    return { ok: true, value: read };
  } catch (error: unknown) {
    return { ok: false, error };
  }
}

/** What a bodiless answer carries: its status, the cookies it sets, where it sends the browser (if anywhere). */
interface Bare {
  readonly status: 204 | 302;
  readonly cookies: readonly string[];
  readonly location?: string;
}

/** An answer with no body and no caching. */
export function bare(c: Ctx, { status, cookies, location }: Bare): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Request-Id': c.get('requestId') });
  if (location !== undefined) headers.set('Location', location);
  for (const line of cookies) headers.append('Set-Cookie', line);
  return new Response(null, { status, headers });
}
