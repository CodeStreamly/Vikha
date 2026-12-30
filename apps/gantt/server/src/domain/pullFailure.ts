// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why the task source, or the page with the priorities, could not be read, in a few fixed kinds and Vikha's own words for each.
 *
 * @security everyone who sees the plan - the reason is one of these sentences and never the source's own text, which
 * may name an address, an account or a person
 */

import type { GanttPlan, PullFailure } from '@vikha/domain';

/** The words of each kind, for whoever has none of their own for it. */
const WORDS: Readonly<Record<PullFailure, string>> = {
  signIn: 'the access token has expired or was revoked',
  access: 'the tracker account may not read the project',
  missing: 'the tracker or its project was not found at the address in the settings',
  busy: 'the tracker asked to wait: too many requests',
  silent: 'the tracker did not answer',
  unreadable: 'the tracker gave an answer Vikha could not read',
  part: 'some of the chosen projects could not be read; the others are up to date',
  other: 'the tasks could not be read',
};

/** Why the priorities were not read: they are one page, so never a part of it. */
type PageFailure = Exclude<PullFailure, 'part'>;

/** The words of each kind for the priorities, read from the page that ranks the projects. */
const OF_PRIORITIES: Readonly<Record<PageFailure, string>> = {
  signIn: WORDS.signIn,
  access: 'the tracker account may not read their page',
  missing: 'their page was not found at the address in the settings',
  busy: WORDS.busy,
  silent: WORDS.silent,
  unreadable: 'their page gave an answer Vikha could not read',
  other: 'their page could not be read',
};

/** The priorities were not read, for a reason of this kind; its `cause` is what the page answered. */
export class PrioritiesUnreadError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'PrioritiesUnreadError';
  /** Why, in the core's words. */
  readonly failure: PageFailure;

  /** The error of this kind. */
  constructor(failure: PageFailure, options?: ErrorOptions) {
    super('The priorities were not read', options);
    this.failure = failure;
  }
}

/** What is noted on the plan when its priorities were not read, in plain words; of an error of no known kind, that alone. */
export function prioritiesNote(error: unknown): string {
  return `Priorities not read: ${OF_PRIORITIES[error instanceof PrioritiesUnreadError ? error.failure : 'other']}`;
}

/** What a reading of only a part of the chosen projects adds to its notes: that it was one, naming no project. */
export function partNotes({ sync }: Pick<GanttPlan, 'sync'>): string[] {
  const words = WORDS.part;
  return sync?.failure === 'part' ? [`${words.slice(0, 1).toUpperCase()}${words.slice(1)}`] : [];
}

/** The failure in plain words. */
export function pullFailureWords(failure: PullFailure): string {
  return WORDS[failure];
}
