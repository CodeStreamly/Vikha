// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cookie a kept sign-in lives in, `vikha_in_<slot>_<the second it was made at>`: written, dropped, read back.
 *
 * @security every request - what a cookie holds is checked for its shape here, and whom it names never taken from it
 */
import { z } from 'zod';
import type { KeptSignIn } from '../application/switcher.ts';
import { KEPT } from '../common/kept.ts';
import { cookie, jsonIn } from './cookies.ts';

/** The longest Set-Cookie line every browser stores, in bytes: a longer one is refused whole, and the sign-in lost. */
export const LONGEST = 4096;

/** The most workspaces entered a cookie keeps. */
const MOST_ENTERED = 50;

/** The start of a kept sign-in's cookie's name. */
export const PREFIX = 'vikha_in_';

/**
 * A kept sign-in's cookie in a Cookie header: its slot (`n` or `a` and twenty hex digits), the second it was made at
 * (up to eleven digits, none when not told) and its value caught.
 */
const KEPT_COOKIE = /(?:^|;)\s*vikha_in_([an][0-9a-f]{20})(?:_([1-9]\d{0,10}))?=([^;]*)/gu;

/** What the pattern catches of a kept sign-in's cookie: the whole, its slot, its second and its value. */
const CAUGHT = z.tuple([z.string(), z.string(), z.string().optional(), z.string()]);

/** A kept sign-in's cookie's value, once read. */
const KEPT_SIGN_IN = z
  .object({
    way: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('name'), name: z.string().min(1).max(200), mark: z.string().min(1).max(64) }).strict(),
      z
        .object({
          kind: z.literal('account'),
          session: z.object({ access: z.string().min(1).max(4096), refresh: z.string().min(1).max(1024) }).strict(),
          email: z.string().max(320),
        })
        .strict(),
    ]),
    entered: z.array(z.object({ id: z.string().max(64), name: z.string().max(200) }).strict()).max(MOST_ENTERED),
  })
  .strict();

/** What tells a kept sign-in's cookie from the others: its slot, and the second it was made at. */
type Named = Pick<KeptSignIn, 'slot' | 'at'>;

/** The name of the cookie this sign-in is kept in. */
export function nameOf({ slot, at }: Named): string {
  return at === 0 ? `${PREFIX}${slot}` : `${PREFIX}${slot}_${String(at)}`;
}

/** The sign-in a cookie of this name with this value keeps; none when the value is not one. */
function signInOfValue(named: Named, value: string): KeptSignIn[] {
  const read = jsonIn(value);
  const parsed = read.ok ? KEPT_SIGN_IN.safeParse(read.value) : null;
  return parsed?.success === true ? [{ ...named, ...parsed.data }] : [];
}

/**
 * Every sign-in in this Cookie header, the first of each cookie's name; a cookie that is not one, in its name or its
 * value, is no sign-in.
 */
export function signInsIn(header: string): KeptSignIn[] {
  const first = new Map<string, { readonly named: Named; readonly value: string }>();
  for (const match of header.matchAll(KEPT_COOKIE)) {
    const [, slot, second, value] = CAUGHT.parse([...match]);
    const named = { slot, at: Number(second ?? 0) };
    if (!first.has(nameOf(named))) first.set(nameOf(named), { named, value });
  }
  return [...first.values()].flatMap(({ named, value }) => signInOfValue(named, value));
}

/**
 * The Set-Cookie line that keeps this sign-in, no longer than a browser stores (or than told).
 *
 * @remarks
 * Past that the workspaces entered first are forgotten, never the open one. A forgotten one is still listed while the
 * person belongs to it: the list is only what the browser remembers, also once the sign-in ran out.
 */
export function signInLine(signIn: KeptSignIn, open?: string, longest = LONGEST): string {
  const { way, entered } = signIn;
  const value = Buffer.from(JSON.stringify({ way, entered })).toString('base64url');
  const line = cookie(nameOf(signIn), value, { path: '/', seconds: KEPT });
  const first = entered.findIndex(({ id }) => id !== open);
  if (first < 0 || (line.length <= longest && entered.length <= MOST_ENTERED)) return line;
  return signInLine({ ...signIn, entered: entered.toSpliced(first, 1) }, open, longest);
}

/** The Set-Cookie line that drops this sign-in. */
export function droppedLine(signIn: Named): string {
  return cookie(nameOf(signIn), '', { path: '/', seconds: 0 });
}

/** The room a sign-in's cookie takes in a Cookie header, in bytes, the two that part it from the next included. */
export function roomOf(signIn: KeptSignIn): number {
  return signInLine(signIn).indexOf(';') + 2;
}
