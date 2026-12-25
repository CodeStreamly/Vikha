// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Set-Cookie lines a request leaves for its answer, whatever that is: a session renewed on the way reaches the
 * browser with an answer that failed too.
 *
 * @remarks
 * A refresh token works once, so a new pair that did not reach the browser signs its person out with the next request.
 * What a route writes for the same cookie itself is newer and wins, so a sign-in signed out stays out.
 */
import type { MiddlewareHandler } from 'hono';
import type { Bound, Ctx } from './answering.ts';

/** The cookie's name a Set-Cookie line sets. */
function nameSet(line: string): string {
  return line.slice(0, line.indexOf('='));
}

/** The Set-Cookie lines, the last one for each cookie only, in the order of each one's last. */
export function lastPerName(lines: readonly string[]): string[] {
  return lines.filter((line, at) => !lines.slice(at + 1).some((later) => nameSet(later) === nameSet(line)));
}

/** Have these lines sent with the answer, whatever it is; a line it sets itself for the same cookie wins. */
export function passOn(c: Ctx, lines: readonly string[]): void {
  c.set('passed', [...passedOn(c), ...lines]);
}

/** The lines left for the answer so far. */
export function passedOn(c: Ctx): readonly string[] {
  return c.get('passed') ?? [];
}

/** Every answer, one that failed too, carries the lines left for it that it does not set itself. */
export function passedKept(): MiddlewareHandler<Bound> {
  return async (c, next) => {
    await next();
    const written = new Set(c.res.headers.getSetCookie().map(nameSet));
    const left = lastPerName(passedOn(c)).filter((line) => !written.has(nameSet(line)));
    for (const line of left) c.res.headers.append('Set-Cookie', line);
  };
}
