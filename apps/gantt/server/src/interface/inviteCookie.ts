// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cookie an opened invitation waits in while its person signs in: its token, for an hour.
 *
 * @security an invitation's token - closed to the page's scripts and never in an address, so it is in no log; it lets
 * in nobody but a person proven to have the invited address
 */
import type { Ctx } from './answering.ts';
import { cookie, cookieOf } from './cookies.ts';

/** The Set-Cookie line that keeps this token for as many seconds. */
function lineOf(token: string, seconds: number): string {
  return cookie('vikha_invite', token, { path: '/', seconds });
}

/** The Set-Cookie line that keeps the invitation with this token, for an hour. */
export function inviteLine(token: string): string {
  return lineOf(token, 60 * 60);
}

/** The Set-Cookie line that drops the invitation kept. */
export const NO_INVITE = lineOf('', 0);

/** The token of the invitation the browser keeps; null for none. */
export function inviteKept(c: Ctx): string | null {
  const kept = cookieOf(c, 'vikha_invite') ?? '';
  return kept === '' ? null : kept;
}
