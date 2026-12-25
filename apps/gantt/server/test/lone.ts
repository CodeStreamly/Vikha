// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The lone session's two cookies in a test's browser: a dead one given to it, and what it was sent and still holds.
 */
import type { HostBrowser } from './hostBrowser.ts';

/** The lone session's two cookies. */
export const LONE = ['vikha_access', 'vikha_refresh'];

/** The lines that take both cookies from the browser. */
export const DROPPED = [
  'vikha_access=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
  'vikha_refresh=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
];

/** The browser given a lone session no sign-in server knows, at the address. */
export function givenDead(browser: HostBrowser, origin: string): void {
  browser.keep(new URL(origin).hostname, ['vikha_access=gone; Path=/', 'vikha_refresh=gone-too; Path=/']);
}

/** The lone session's cookies the browser sends to the address. */
export function loneNames(browser: HostBrowser, origin: string): string[] {
  return browser.names(new URL(origin).hostname).filter((name) => LONE.includes(name));
}

/** The lines the browser was sent for the lone session's cookies. */
export function loneSet(browser: HostBrowser): string[] {
  return browser.set.filter((line) => /^vikha_(access|refresh)=/u.test(line));
}
