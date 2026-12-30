// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The lines every history is made of, and what a form sends to add one.
 */

/** One kept change to a payment, a procurement or a project: when, who, what, in words, and why. */
export interface LogEntry<A extends string> {
  at: string;
  by: string;
  /** The agent that made it for that person; absent when the person did. */
  agent?: string;
  action: A;
  summary: string;
  comment: string;
  /** On a line whose words are closed to its reader: `summary` says only that there was a change. */
  closed?: true;
}

/** What a form sends with a change to a payment, a procurement or a project. */
export interface Change<A extends string> {
  action: A;
  by: string;
  /** The agent that makes it for that person: named by the server alone, taken from no form. */
  agent?: string;
  comment: string;
  summary: string;
}
