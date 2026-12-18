// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The cookies the server keeps a person by: written closed to the page's scripts, read back from a request. */
import type { Ctx } from './answering.ts';

/** How long a person is kept, in seconds: thirty days. */
export const KEPT = 30 * 24 * 60 * 60;

/** A Set-Cookie line: closed to the page's scripts, sent only over https and on top-level navigation. */
export function cookie(
  name: string,
  value: string,
  scope: { readonly path: string; readonly seconds: number },
): string {
  return `${name}=${value}; Path=${scope.path}; Max-Age=${String(scope.seconds)}; HttpOnly; Secure; SameSite=Lax`;
}

/** The value of the request's cookie of this name; undefined when it sends none. */
export function cookieOf(c: Ctx, name: string): string | undefined {
  const pair = c.req
    .header('Cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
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
