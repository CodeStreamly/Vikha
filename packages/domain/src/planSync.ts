// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the task source's pulls go, as the plan says it.
 *
 * @remarks
 * Absent from a plan that cannot go stale: no task source is connected, or its tasks are invented.
 */

/** The kinds of failure to read the task source; `part` is a pull that read some of the chosen projects, not all. */
export const PULL_FAILURES = ['signIn', 'access', 'missing', 'busy', 'silent', 'unreadable', 'part', 'other'] as const;

/** A kind of failure to read the task source. */
export type PullFailure = (typeof PULL_FAILURES)[number];

/**
 * How the task source's pulls go: what the workspace's people call the source, the time zone `asOf` is in, and why the
 * last pull failed, its kind for the page to say in the person's language and plain English words for whoever has none
 * for the kind.
 */
export interface PlanSync {
  source: string;
  timezone: string;
  failure?: PullFailure;
  error?: string;
}
