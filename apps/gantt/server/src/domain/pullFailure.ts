// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why the task source could not be read, in a few fixed kinds and Vikha's own words for each.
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

/** What a reading of only a part of the chosen projects adds to its notes: that it was one, naming no project. */
export function partNotes({ sync }: Pick<GanttPlan, 'sync'>): string[] {
  const words = WORDS.part;
  return sync?.failure === 'part' ? [`${words.slice(0, 1).toUpperCase()}${words.slice(1)}`] : [];
}

/** The failure in plain words. */
export function pullFailureWords(failure: PullFailure): string {
  return WORDS[failure];
}
