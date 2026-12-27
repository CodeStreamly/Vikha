// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Deciding about the problems of a plan: a check switched off, a problem that is not one, what is said of a task so
 * that a check leaves it alone.
 *
 * @remarks
 * Each decision is one more line; nothing already decided is changed. Whoever edits a rule's area (`areaOfRule`)
 * decides about its problems, in the projects they see; a check of the whole workspace is its settings', and that check
 * and a problem of no single project are decided about by a person who sees every project.
 *
 * @security one who decides - a decision goes to everybody, so it is taken only from one who may change what it is
 *   about, whatever the page showed them
 */
import {
  areaOfRule,
  type Access,
  type Change,
  type CheckAction,
  type CheckDecision,
  type Dismissal,
  type DismissalAction,
  type GanttItem,
  type ItemMark,
  type LogEntry,
} from '@vikha/domain';
import { changeProblem, logged, RefusedError } from './recording.ts';
import { refuseUnlessAllSeen } from './wholeWorkspace.ts';

/** A decision about a check, with its line of the history. */
export interface CheckDecided extends Pick<CheckDecision, 'rule' | 'project'> {
  readonly entry: LogEntry<CheckAction>;
}

/** A decision about a problem, with its line of the history. */
export interface ProblemDecided extends Pick<Dismissal, 'id' | 'rule' | 'project' | 'facts'> {
  readonly entry: LogEntry<DismissalAction>;
}

/** A mark set on a task or taken off it, with its line of the history. */
export interface MarkDecided {
  readonly item: string;
  readonly mark: ItemMark;
  readonly isOn: boolean;
  readonly entry: LogEntry<'item.mark'>;
}

/** A decision by one who may not make it: refused, saying why. */
export class DecisionRefusedError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'DecisionRefusedError';
}

/** A decision about to be made: who asks and why, their rights, the plan's people, and now to the minute. */
export interface Deciding<A extends string> {
  readonly change: Change<A>;
  readonly access: Access;
  readonly people: ReadonlySet<string>;
  readonly at: string;
}

/** The decision as the plan shows it. */
export function checkShown({ rule, project, entry }: CheckDecided): CheckDecision {
  const { action, by, at, comment } = entry;
  return { rule, project, on: action !== 'check.off', by, at, comment };
}

/** The decision as the plan shows it. */
export function problemShown({ id, rule, project, facts, entry }: ProblemDecided): Dismissal {
  const { action, by, at, comment } = entry;
  return { id, rule, project, facts, returned: action === 'problem.return', by, at, comment };
}

/**
 * The line of the history of this decision.
 *
 * @throws RefusedError when who makes it, the reason it needs or its summary is missing.
 */
function entryFor<A extends string>({ change, people, at }: Deciding<A>): LogEntry<A> {
  const problem = changeProblem(change, people);
  if (problem !== null) throw new RefusedError(problem);
  return logged(change, at);
}

/** Refuse one who does not edit the area this rule is of. */
function refuseUnlessEditor({ areas }: Access, rule: string): void {
  const area = areaOfRule(rule);
  if (areas[area] !== 'edit') throw new DecisionRefusedError(`You may not edit the ${area}, so not decide about this`);
}

/**
 * The check of this rule switched off, on again or kept, for a project the person sees or (null) for the workspace.
 *
 * @throws DecisionRefusedError when they may not; OutOfReachError when it is for the workspace and they do not see every
 * project; RefusedError as {@link entryFor}.
 *
 * @knownIssue defect - a check of a person's whole week is taken for one project too, where it changes nothing (#793)
 */
export function checkDecided(
  { rule, project }: Pick<CheckDecision, 'rule' | 'project'>,
  deciding: Deciding<CheckAction>,
): CheckDecided {
  refuseUnlessEditor(deciding.access, rule);
  if (project === null && deciding.access.areas.settings !== 'edit') {
    throw new DecisionRefusedError('Only one who edits the settings decides about a check of the whole workspace');
  }
  if (project === null) {
    refuseUnlessAllSeen(deciding.access.projects, 'decides about a check of the whole workspace');
  }
  return { rule, project, entry: entryFor(deciding) };
}

/**
 * The problem said not to be one, by the facts it rests on now, or taken back.
 *
 * @throws DecisionRefusedError when the person may not; OutOfReachError when it is of no project and they do not see
 * every one; RefusedError as {@link entryFor}.
 */
export function problemDecided(
  { id, rule, project, facts }: Pick<Dismissal, 'id' | 'rule' | 'project' | 'facts'>,
  deciding: Deciding<DismissalAction>,
): ProblemDecided {
  refuseUnlessEditor(deciding.access, rule);
  if (project === null) refuseUnlessAllSeen(deciding.access.projects, 'decides about a problem of no single project');
  return { id, rule, project, facts, entry: entryFor(deciding) };
}

/** What is wrong with this mark on this task; null when nothing is. */
function markProblem({ type }: GanttItem, mark: ItemMark): string | null {
  if (mark === 'noDate') return type === 'epic' ? null : 'only a milestone lives without a date';
  return type === 'epic' ? 'a milestone is nobody’s to share: mark its tasks' : null;
}

/**
 * The mark set on the task or taken off it.
 *
 * @throws DecisionRefusedError when the person may not edit the chart; RefusedError when the task takes no such mark,
 * or as {@link entryFor}.
 *
 * @knownIssue design - the page offers the mark to whoever may edit the tasks, here it takes the right to the chart
 * (#794)
 */
export function markDecided(
  item: GanttItem,
  { mark, on: isOn }: { readonly mark: ItemMark; readonly on: boolean },
  deciding: Deciding<'item.mark'>,
): MarkDecided {
  if (deciding.access.areas.chart !== 'edit') throw new DecisionRefusedError('You may not edit the chart');
  const problem = markProblem(item, mark);
  if (problem !== null) throw new RefusedError(problem);
  return { item: item.key, mark, isOn, entry: entryFor(deciding) };
}
