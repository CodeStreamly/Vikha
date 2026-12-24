// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a sign-in and the trial of a client share over HTTP: sending the browser on, and where their answers come. */
import { siteOrigin, type Ctx } from './answering.ts';
import { bare } from './cookies.ts';

/** An answer sending the browser elsewhere, with these cookies set. */
export function sentTo(c: Ctx, location: string, cookies: readonly string[]): Response {
  return bare(c, { status: 302, cookies, location });
}

/** The address the answer to a sign-in begun by this request ends up at. */
export function backHere(c: Ctx): string {
  return `${siteOrigin(c)}/auth/back`;
}
