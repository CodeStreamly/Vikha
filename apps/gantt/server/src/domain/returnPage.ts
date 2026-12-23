// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page of the copy a sign-in ends on: the one it started from, when a person may start one there.
 *
 * @security the start of a sign-in, open to anyone - it ends on a page named here, never on another site, nor on an
 * address that does something when it is opened
 */
import { CONSENT_PAGE, isPageKept } from '@vikha/domain';
import { INVITE_PAGE } from './invitation.ts';

/** The copy's start, where a sign-in ends unless it started from another page. */
export const START = '/';

/** The pages besides the start that a sign-in may start from: each only shows itself when it is opened. */
const PAGES = new Set(['/workspace/delete', CONSENT_PAGE, INVITE_PAGE]);

/**
 * The page asked for, when it is one of the copy's at this origin; else the start.
 *
 * @remarks
 * A browser reads some addresses otherwise than they are written (a backslash is a slash, a tab is nothing), so the
 * page is read as a browser reads it and must come out exactly as it was asked for, at the copy's own origin. A
 * backslash in the query, which reading leaves as it is, is refused too.
 */
export function returnPage(asked: string, origin: string): string {
  if (!isPageKept(asked) || asked.includes('\\') || !URL.canParse(asked, origin)) return START;
  const read = new URL(asked, origin);
  const isAsWritten = `${read.origin}${read.pathname}${read.search}` === `${origin}${asked}`;
  return isAsWritten && PAGES.has(read.pathname) ? asked : START;
}
