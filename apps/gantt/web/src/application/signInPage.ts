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

/** What a sign-in tells there that ended by itself, on no page of its own: its code, and what goes with it. */
const [LOST, ...BESIDE_LOST] = ['error_code', 'error', 'error_description'] as const;

/** The code of one that took so long that who began it was forgotten. */
const FORGOTTEN = 'bad_oauth_state';

/**
 * Why a sign-in let nobody in, or whoever is in is asked again: the server's fixed word for it, which SignIn has words
 * for, null where the server names none, and its sentence.
 */
export interface SignInRefusal {
  readonly kind: string | null;
  readonly message: string;
}

/** The reason a sign-in came back with, as this query tells it; null when it came back with none. */
export function refusalIn(search: string): SignInRefusal | null {
  const query = new URLSearchParams(search);
  const [message, lost] = [query.get(SAID), query.get(LOST)];
  if (message !== null) return { kind: query.get(KIND), message };
  return lost === null ? null : { kind: lost === FORGOTTEN ? 'expired' : 'Default', message: lost };
}

/** This address with the reason a sign-in was refused, for the page there to take. */
export function refusedAt(url: string, { kind, message }: SignInRefusal): string {
  const page = url.slice(0, url.search(/#|$/u));
  const told = new URLSearchParams({ [SAID]: message, ...(kind !== null && { [KIND]: kind }) });
  return `${page}${page.includes('?') ? '&' : '?'}${told.toString()}${url.slice(page.length)}`;
}

/** The account a sign-in came back with that is in no team of the copy, so it was not let in; null for any other end. */
export function strangerIn(search: string): string | null {
  const query = new URLSearchParams(search);
  return query.get(KIND) === 'AccessDenied' ? query.get(ACCOUNT) : null;
}

/** The page at this path and query, without what a sign-in that let nobody in told of itself. */
export function pageAt(pathname: string, search: string): string {
  const query = new URLSearchParams(search);
  for (const told of [SAID, KIND, ACCOUNT, LOST, ...BESIDE_LOST]) query.delete(told);
  return query.size === 0 ? pathname : `${pathname}?${query.toString()}`;
}

/** The page at this address with the view of the plan it names, without what a sign-in told of itself. */
export function pageOf({ pathname, search, hash }: PageAddress): string {
  const page = pageAt(pathname, search);
  return isViewNamed(hash) ? `${page}${hash}` : page;
}
