// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The hours of a plan as one to whom somebody's load is closed may see them: what each task took, never who logged it or when.
 *
 * @remarks
 * A task's hours stand on the first day logged on it, in one record of nobody, as a task's own line already tells; so
 * what was earned and spent by today counts as for everyone, while the curve of the weeks behind counts a task's
 * hours from its first day. The hours of those whose load is open, and one's own, stay as logged.
 *
 * @security one to whom a person's load is closed - how much that person logged and on which day is not told
 */
import type { CheckDecision, Dismissal, Problem, ProblemRule, Worklog } from '@vikha/domain';
import type { Rights } from './rights.ts';

/** Nobody of the plan: whose hours those are is not told. */
const UNTOLD = '';

/** The two records as one of nobody, on the earlier day. */
function together(one: Worklog, other: Worklog): Worklog {
  const date = [one.date, other.date].toSorted().reduce((earlier) => earlier);
  return { person: UNTOLD, date, hours: one.hours + other.hours, key: one.key };
}

/** Whether somebody is told how much this person works; one's own load always. */
export function isLoadSeen(rights: Rights, person: string): boolean {
  return rights.seesOf('load', person);
}

/** These hours, of those whose load is open to somebody as logged, everybody else's as one record a task. */
export function hoursUntold(worklogs: readonly Worklog[], rights: Rights): Worklog[] {
  const told = worklogs.filter(({ person }) => isLoadSeen(rights, person));
  const byTask = new Map<string, Worklog>();
  for (const log of worklogs) {
    if (isLoadSeen(rights, log.person)) continue;
    byTask.set(log.key, together(byTask.get(log.key) ?? { ...log, hours: 0 }, log));
  }
  return [...told, ...byTask.values()];
}

/** The rules of the problems that say how much a person works: a week over the norm, and whose hours are on another's task. */
const OF_LOAD: ReadonlySet<string> = new Set<ProblemRule>(['overNorm', 'hoursElsewhere']);

/** Whom the facts of hours on another's task name: the assignee, who logged the most, and all who logged. */
const NAMED = /(?<=(?:^|;)(?:assignee|person|who)=)[^;]+/gu;

/** Whose load a problem said not to be one is about: an over-full week's id names them, another's facts do. */
function saidOf({ rule, id, facts }: Dismissal): string[] {
  if (rule === 'overNorm') return id.split(':').slice(1, 2);
  return [...facts.matchAll(NAMED)].flatMap(([people]) => people.split('+'));
}

/** Whether a decision about the problems is of nobody's load, or of loads all open to somebody; of a check, anybody's. */
export function isLoadDecisionSeen(rights: Rights, one: CheckDecision | Dismissal): boolean {
  if (!OF_LOAD.has(one.rule)) return true;
  if (!('facts' in one)) return rights.mayOthers('load', 'see');
  const whose = saidOf(one);
  return whose.length > 0 && whose.every((person) => isLoadSeen(rights, person));
}

/**
 * Whether the problem tells nobody's load, or that of people whose load is open to somebody: of hours on another's task
 * the assignee's too, or theirs would be taken for somebody else's.
 */
export function isLoadProblemSeen(rights: Rights, { rule, person, args }: Problem): boolean {
  if (!OF_LOAD.has(rule)) return true;
  const told = rule === 'overNorm' ? [person] : [args['who'], args['assignee']].flat();
  return told.every((whose) => typeof whose === 'string' && isLoadSeen(rights, whose));
}
