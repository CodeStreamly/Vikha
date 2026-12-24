// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What was decided about the problems, as one person may see it.
 *
 * @security one who sees only a part - a decision names who made it and why, which is said inside the team: it goes
 *   only to one who sees the people or decides themselves, of a rule whose area they see, about a project they see or
 *   the whole workspace; anyone else is sent the problems that are left, with no word that there were others
 */
import { areaOfRule, type Access, type CheckDecision, type Dismissal, type GanttPlan } from '@vikha/domain';
import { isLoadRuleSeen } from './seenHours.ts';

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

/** The plan with only the decisions one with this access is told of, and the marks of its own tasks alone. */
export function withDecisionsSeen(plan: GanttPlan, access: Access): GanttPlan {
  const { checks, dismissed, marks, items } = plan;
  const isTold = tellerOf(access);
  const keys = new Set(items.map(({ key }) => key));
  return {
    ...plan,
    ...(checks === undefined ? {} : { checks: checks.filter(isTold) }),
    ...(dismissed === undefined ? {} : { dismissed: dismissed.filter(isTold) }),
    ...(marks === undefined
      ? {}
      : { marks: Object.fromEntries(Object.entries(marks).filter(([key]) => keys.has(key))) }),
  };
}

/** The decisions one with this access is not told of: the server leaves out what they are about by itself. */
export function decisionsUntold({ checks = [], dismissed = [] }: Decisions, access: Access): Required<Decisions> {
  const isTold = tellerOf(access);
  return { checks: checks.filter((one) => !isTold(one)), dismissed: dismissed.filter((one) => !isTold(one)) };
}
