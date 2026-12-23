// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why the task source could not be read, in a few fixed kinds and Vikha's own words for each.
 *
 * @security everyone who sees the plan - the reason is one of these sentences and never the source's own text, which
 * may name an address, an account or a person
 */

/** The kinds of failure to read the task source. */
export const PULL_FAILURES = ['signIn', 'access', 'missing', 'busy', 'silent', 'unreadable', 'other'] as const;

/** A kind of failure to read the task source. */
export type PullFailure = (typeof PULL_FAILURES)[number];

/** The words of each kind, as the page puts them after «Last error:». */
const WORDS: Readonly<Record<PullFailure, string>> = {
  signIn: 'the access token has expired or was revoked',
  access: 'the tracker account may not read the project',
  missing: 'the tracker or its project was not found at the address in the settings',
  busy: 'the tracker asked to wait: too many requests',
  silent: 'the tracker did not answer',
  unreadable: 'the tracker gave an answer Vikha could not read',
  other: 'the tasks could not be read',
};

/** The failure in plain words. */
export function pullFailureWords(failure: PullFailure): string {
  return WORDS[failure];
}
