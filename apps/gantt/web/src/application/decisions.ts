// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Deciding about the problems: what GanttApp sends when a check is switched, a problem is not one, or a task is marked.
 */
import type { CheckDecision, Dismissal } from '@vikha/domain';
import type { CheckRecord, DismissRecord } from '../../../design-system/index.d.ts';
import type { DecisionChange, DecisionsStore } from './ports.ts';

/**
 * Keep the decision, whichever of the two it is.
 *
 * @remarks
 * GanttApp hands both over through one callback; only a problem has an id. Resolves to the decision as kept, which
 * GanttApp adds to its list; rejects with the server's reason, which the window shows.
 */
export function saveDecision(
  store: DecisionsStore,
  about: CheckRecord | DismissRecord,
  change: DecisionChange,
): Promise<CheckDecision | Dismissal> {
  if ('id' in about) return store.problem({ id: about.id, facts: about.facts }, change);
  return store.check({ rule: about.rule, project: about.project }, change);
}
