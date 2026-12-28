// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of the problems' decisions need from outside: the decisions a workspace keeps. */
import type { CheckDecision, Dismissal } from '@vikha/domain';
import type { CheckDecided, MarkDecided, ProblemDecided } from '../domain/deciding.ts';
import type { MarkSaid } from '../domain/keysNow.ts';

/** What was decided: the checks and the problems in the order of the decisions, and the last word on each mark, in order too. */
export interface KeptDecisions {
  readonly checks: readonly CheckDecision[];
  readonly dismissed: readonly Dismissal[];
  readonly marks: readonly MarkSaid[];
}

/** The decisions of a workspace, each only ever added. */
export interface DecisionsStore {
  /** What was decided till now. */
  all(): Promise<KeptDecisions>;
  /** Keep a decision about a check. */
  keepCheck(decided: CheckDecided): Promise<void>;
  /** Keep a decision about a problem. */
  keepProblem(decided: ProblemDecided): Promise<void>;
  /** Keep a mark set on a task or taken off it. */
  keepMark(decided: MarkDecided): Promise<void>;
}
