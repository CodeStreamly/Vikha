// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page a sign-in comes back to, as the server keeps it and the page asks for it: the consent window's, a view of the plan, and the longest. */

/** The consent window's own address: it shows the client's request in its query and nothing more, so a sign-in may end on it. */
export const CONSENT_PAGE = '/connect';

/**
 * Whether an address's fragment names a view of the plan (`#/project?item=prj:p1`), as the page writes its own address.
 *
 * @remarks
 * Any other fragment is not told on: an invitation's is its token.
 */
export function isViewNamed(hash: string): boolean {
  return /^#\/[a-z]/iu.test(hash);
}

/**
 * The longest page a sign-in comes back to, its query included.
 *
 * @remarks
 * The page waits in one cookie beside the sign-in's proof, base64 of both, and a browser keeps no cookie over 4096
 * bytes, its name and attributes counted (RFC 6265 §6.1). The longest proof, on the longest host name, leaves about
 * 2500 characters; 2048 keeps a margin.
 */
const LONGEST = 2048;

/** Whether a sign-in can come back to this page: whether it is short enough to be kept on the way. */
export function isPageKept(page: string): boolean {
  return page.length <= LONGEST;
}
