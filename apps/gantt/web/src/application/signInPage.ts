// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page of the copy a sign-in started from, as the server is asked to end on it. */
import { isViewNamed } from '@vikha/domain';

/** An address's path, query and fragment. */
export interface PageAddress {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

/** The page at this path and query, without the reason a sign-in came back with. */
export function pageAt(pathname: string, search: string): string {
  const query = new URLSearchParams(search);
  query.delete('signIn');
  return query.size === 0 ? pathname : `${pathname}?${query.toString()}`;
}

/** The page at this address with the view of the plan it names, without the reason a sign-in came back with. */
export function pageOf({ pathname, search, hash }: PageAddress): string {
  const page = pageAt(pathname, search);
  return isViewNamed(hash) ? `${page}${hash}` : page;
}
