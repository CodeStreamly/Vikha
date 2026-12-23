// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the task source's pulls go, as the plan says it.
 *
 * @remarks
 * Absent from a plan that cannot go stale: no task source is connected, or its tasks are invented.
 */

/** How the task source's pulls go: the time zone `asOf` is in, and why the last pull failed, in plain words. */
export interface PlanSync {
  timezone: string;
  error?: string;
}
