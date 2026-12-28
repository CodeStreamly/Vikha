// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The pages of the copy by their address: the one a sign-in started from, as the server is asked to end on it, and the list. */
import { isViewNamed } from '@vikha/domain';

/** The list of a person's workspaces, to pick one. */
export const PICK_PAGE = '/?pick=workspace';

/** An address's path, query and fragment. */
export interface PageAddress {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

/** What a sign-in that let nobody in tells in the query of the page it ends on: its sentence, its kind and the account. */
const [SAID, KIND, ACCOUNT] = ['signIn', 'signInWhy', 'signInAccount'] as const;

/** The account a sign-in came back with that is in no team of the copy, so it was not let in; null for any other end. */
export function strangerIn(search: string): string | null {
  const query = new URLSearchParams(search);
  return query.get(KIND) === 'not-a-member' ? query.get(ACCOUNT) : null;
}

/** The page at this path and query, without what a sign-in that let nobody in told of itself. */
export function pageAt(pathname: string, search: string): string {
  const query = new URLSearchParams(search);
  for (const told of [SAID, KIND, ACCOUNT]) query.delete(told);
  return query.size === 0 ? pathname : `${pathname}?${query.toString()}`;
}

/** The page at this address with the view of the plan it names, without what a sign-in told of itself. */
export function pageOf({ pathname, search, hash }: PageAddress): string {
  const page = pageAt(pathname, search);
  return isViewNamed(hash) ? `${page}${hash}` : page;
}
