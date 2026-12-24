// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of what people decide about the problems: the store in memory, a change of each kind by pm-1 with its reason,
 * and a check and a problem as they were decided.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/decisionFactories.test.ts`.
 */
import type { Change, CheckDecision, Dismissal, ItemMarks } from '@vikha/domain';
import type { DecisionsStore, KeptDecisions } from '../src/application/ports.ts';
import {
  checkShown,
  problemShown,
  type CheckDecided,
  type MarkDecided,
  type ProblemDecided,
} from '../src/domain/deciding.ts';

/** The site's check for a missing charter, switched off by pm-1 on 3 Dec 2026. */
export function makeCheckDecision(over: Partial<CheckDecision> = {}): CheckDecision {
  const said = { by: 'pm-1', at: '2026-12-03T14:05', comment: 'agreed with the client' };
  return { rule: 'charterMissing', project: 'site', on: false, ...said, ...over };
}

/** The site's milestone «Launch» said not to be overdue by pm-1 on 3 Dec 2026. */
export function makeDismissed(over: Partial<Dismissal> = {}): Dismissal {
  const about = { id: 'overdue:AC-1', rule: 'overdue', project: 'site', facts: 'due=2026-12-01;status=In Progress' };
  const said = { by: 'pm-1', at: '2026-12-03T14:05', comment: 'agreed with the client' };
  return { ...about, returned: false, ...said, ...over };
}

/** What the page sends with a decision by pm-1, its reason given; any of it may be given. */
export function makeDecisionChange<A extends string>(action: A, over: Partial<Change<A>> = {}): Change<A> {
  return { action, by: 'pm-1', comment: 'agreed with the client', summary: 'told by the page', ...over };
}

/** The decisions kept in memory, each as it was told to the store too. */
export class MemoryDecisions implements DecisionsStore {
  told: (CheckDecided | ProblemDecided | MarkDecided)[] = [];
  readonly #given: Partial<KeptDecisions>;

  /** The store holding these from before. */
  constructor(given: Partial<KeptDecisions> = {}) {
    this.#given = given;
  }

  /** What was decided till now. */
  all(): Promise<KeptDecisions> {
    const { checks = [], dismissed = [], marks: before = {} } = this.#given;
    const marks: ItemMarks = { ...before };
    for (const one of this.told) {
      if ('item' in one) marks[one.item] = { ...marks[one.item], [one.mark]: one.isOn };
    }
    return Promise.resolve({
      checks: [...checks, ...this.told.flatMap((one) => ('id' in one || 'item' in one ? [] : [checkShown(one)]))],
      dismissed: [...dismissed, ...this.told.flatMap((one) => ('id' in one ? [problemShown(one)] : []))],
      marks,
    });
  }

  /** Keep a decision about a check. */
  keepCheck = (decided: CheckDecided): Promise<void> => this.#keep(decided);

  /** Keep a decision about a problem. */
  keepProblem = (decided: ProblemDecided): Promise<void> => this.#keep(decided);

  /** Keep a mark set on a task or taken off it. */
  keepMark = (decided: MarkDecided): Promise<void> => this.#keep(decided);

  /** Keep the decision as it was told. */
  #keep(decided: CheckDecided | ProblemDecided | MarkDecided): Promise<void> {
    this.told.push(decided);
    return Promise.resolve();
  }
}
