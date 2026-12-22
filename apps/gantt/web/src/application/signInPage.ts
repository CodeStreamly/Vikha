// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page of the copy a sign-in started from, as the server is asked to end on it. */

/** An address's path and query. */
export interface PageAddress {
  readonly pathname: string;
  readonly search: string;
}

/** The page at this address, without the reason a sign-in came back with. */
export function pageOf({ pathname, search }: PageAddress): string {
  const query = new URLSearchParams(search);
  query.delete('signIn');
  return query.size === 0 ? pathname : `${pathname}?${query.toString()}`;
}
