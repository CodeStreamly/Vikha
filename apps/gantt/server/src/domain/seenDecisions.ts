// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What was decided about the problems, as one person may see it.
 *
 * @security one who sees only a part - a decision names who made it and why, which is said inside the team: it goes
 *   only to one who sees the people or decides themselves, of a rule whose area they see, about a project they see or
 *   the whole workspace. A problem said not to be one was found in the plan of whoever said so, and its record tells
 *   what that plan holds: it goes only with the same problem on the same facts in the plan its reader is sent. Anyone
 *   else is sent the problems that are left, with no word that there were others
 */
import {
  areaOfRule,
  dismissalsOf,
  type Access,
  type CheckDecision,
  type Dismissal,
  type GanttPlan,
  type Problem,
} from '@vikha/domain';
import { isLoadRuleSeen } from './seenHours.ts';
import { withAuthorsNamed } from './seenPeople.ts';

/** The decisions of a plan about its problems. */
type Decisions = Pick<GanttPlan, 'checks' | 'dismissed'>;

/** Whether one with this access is told of a decision. */
function tellerOf(access: Access): (one: CheckDecision | Dismissal) => boolean {
  const { areas, projects } = access;
  const isInside = areas.people !== 'none' || areas.chart === 'edit' || areas.money === 'edit';
  return ({ rule, project }) => {
    const isPlaceSeen = projects === 'all' || project === null || projects.includes(project);
    const isRuleSeen = areas[areaOfRule(rule)] !== 'none' && isLoadRuleSeen(access, rule);
    return isInside && isRuleSeen && isPlaceSeen;
  };
}

/** Whether nothing a problem may rest on is closed to one with this access. */
function isWholeSeen({ areas, projects }: Access): boolean {
  return projects === 'all' && [areas.load, areas.money, areas.timeOff].every((level) => level !== 'none');
}

/**
 * The plan with only the decisions one with this access is told of, and the marks of its own tasks alone.
 *
 * @remarks
 * One who sees only a part is told of no problem said not to be one here: which of them they are told of is known only
 * once the problems of their own plan are found ({@link withDismissalsTold}).
 */
export function withDecisionsSeen(plan: GanttPlan, access: Access): GanttPlan {
  const { checks, dismissed, marks, items } = plan;
  const isTold = tellerOf(access);
  const keys = new Set(items.map(({ key }) => key));
  return {
    ...plan,
    ...(checks === undefined ? {} : { checks: checks.filter(isTold) }),
    ...(dismissed === undefined ? {} : { dismissed: isWholeSeen(access) ? dismissed.filter(isTold) : [] }),
    ...(marks === undefined
      ? {}
      : { marks: Object.fromEntries(Object.entries(marks).filter(([key]) => keys.has(key))) }),
  };
}

/**
 * The plan one with this access is sent, with these problems found in it, and what was said of them in the plan it was
 * cut from; whoever said it comes with it, by name alone when nothing else sent is of them.
 */
export function withDismissalsTold(
  seen: GanttPlan,
  { whole, problems }: { readonly whole: GanttPlan; readonly problems: readonly Problem[] },
  access: Access,
): GanttPlan {
  if (whole.dismissed === undefined || isWholeSeen(access)) return seen;
  const dismissed = dismissalsOf(problems, whole.dismissed).filter(tellerOf(access));
  return withAuthorsNamed({ ...seen, dismissed }, whole.people);
}

/** The decisions that are not in the plan somebody is sent: the server leaves out what they are about by itself. */
export function decisionsUntold({ checks = [], dismissed = [] }: Decisions, seen: Decisions): Required<Decisions> {
  const told = new Set<CheckDecision | Dismissal>([...(seen.checks ?? []), ...(seen.dismissed ?? [])]);
  return { checks: checks.filter((one) => !told.has(one)), dismissed: dismissed.filter((one) => !told.has(one)) };
}
