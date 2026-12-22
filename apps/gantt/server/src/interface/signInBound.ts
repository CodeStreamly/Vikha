// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How many sign-ins a browser keeps: at most eight, in at most 7 KiB of cookies; past either the oldest go, never one
 * in use.
 *
 * @remarks
 * Every request carries every one of them in its Cookie header, and a header too long is refused before the copy sees
 * it: Node takes 16 KiB of headers in all, and a proxy in front less, nginx 8 KiB for one header by default. An
 * account's cookie at Supabase Auth takes 2.1 to 2.4 KB (its access token alone 1.4 KB), so three fit; one of the
 * copy's own client or a name takes less than half a kilobyte. The kilobyte left is for the page's other cookies. The number bounds
 * what one request asks the sign-in server, since the switcher checks each sign-in there.
 */
import type { KeptSignIn } from '../application/switcher.ts';

/** The most sign-ins a browser keeps, and the most that leave it with one answer. */
export const MOST = 8;

/** The most room their cookies take in a Cookie header, in bytes. */
const ROOM = 7 * 1024;

/** How the bound meets the sign-ins: the second it is now, the room each takes, which are in use. */
interface Bounding {
  readonly now: number;
  readonly roomOf: (signIn: KeptSignIn) => number;
  readonly isInUse: (signIn: KeptSignIn) => boolean;
}

/**
 * The sign-ins from the last made to the first, those of one second by slot.
 *
 * @remarks
 * The browser tells when each was made, so a second that is still to come is not believed: it counts as the oldest,
 * and a sign-in cannot outlive the others by it.
 */
export function byNewest(signIns: readonly KeptSignIn[], now: number): KeptSignIn[] {
  const madeAt = ({ at }: KeptSignIn): number => (at > now ? 0 : at);
  return signIns.toSorted((one, other) => madeAt(other) - madeAt(one) || one.slot.localeCompare(other.slot));
}

/** The sign-ins past the bound, the oldest first: those in use are counted before any other and are never past it. */
export function pastBound(signIns: readonly KeptSignIn[], { now, roomOf, isInUse }: Bounding): readonly KeptSignIn[] {
  const newest = byNewest(signIns, now);
  const inUse = newest.filter((one) => isInUse(one));
  const others = newest.filter((one) => !isInUse(one));
  const over: KeptSignIn[] = [];
  let [count, room] = [inUse.length, inUse.reduce((sum, one) => sum + roomOf(one), 0)];
  for (const one of others) {
    [count, room] = [count + 1, room + roomOf(one)];
    if (count > MOST || room > ROOM) over.unshift(one);
  }
  return over;
}
