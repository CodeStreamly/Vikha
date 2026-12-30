// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What was decided about the problems, as one person may see it.
 *
 * @security one who sees only a part - a decision names who made it and why, which is said inside the team: it goes
 *   only to one who sees others' cards or decides themselves, of a rule whose records they see, about a project they see
 *   or the whole workspace. A problem said not to be one was found in the plan of whoever said so, and its record tells
 *   what that plan holds: it goes only with the same problem on the same facts in the plan its reader is sent. Anyone
 *   else is sent the problems that are left, with no word that there were others
 */
import { dismissalsOf, type CheckDecision, type Dismissal, type GanttPlan, type Problem } from '@vikha/domain';
import type { Rights } from './rights.ts';
import { isEverythingSeen, isRuleSeen, kindOfRule } from './ruleKinds.ts';
import { isLoadDecisionSeen } from './seenHours.ts';
import { withAuthorsNamed } from './seenPeople.ts';

/** The decisions of a plan about its problems. */
type Decisions = Pick<GanttPlan, 'checks' | 'dismissed'>;

/** Whether somebody reads the decisions of this rule on the project; those of a rule not known here, who sees everything. */
function isRuleRead(rights: Rights, { rule, project }: CheckDecision | Dismissal): boolean {
  return kindOfRule(rule) === null ? isEverythingSeen(rights) : isRuleSeen(rights, rule, project ?? undefined);
}

/** Whether somebody is told of a decision. */
function tellerOf(rights: Rights): (one: CheckDecision | Dismissal) => boolean {
  const isDeciding = rights.may('plan', 'change') || rights.may('payments', 'change') || rights.may('costs', 'change');
  const isInside = isDeciding || rights.mayOthers('people', 'see');
  return (one) => {
    const isPlaceSeen = one.project === null || rights.sees(one.project);
    return isInside && isPlaceSeen && isRuleRead(rights, one) && isLoadDecisionSeen(rights, one);
  };
}

/**
 * The plan, already cut to what somebody may see, with only the decisions they are told of and the marks of its own tasks
 * alone.
 *
 * @remarks
 * One who sees only a part is told of no problem said not to be one here: which of them they are told of is known only
 * once the problems of their own plan are found ({@link withDismissalsTold}).
 */
export function withDecisionsSeen(plan: GanttPlan, rights: Rights): GanttPlan {
  const { checks, dismissed, marks, items } = plan;
  const isTold = tellerOf(rights);
  const keys = new Set(items.map(({ key }) => key));
  return {
    ...plan,
    ...(checks === undefined ? {} : { checks: checks.filter(isTold) }),
    ...(dismissed === undefined ? {} : { dismissed: isEverythingSeen(rights) ? dismissed.filter(isTold) : [] }),
    ...(marks === undefined
      ? {}
      : { marks: Object.fromEntries(Object.entries(marks).filter(([key]) => keys.has(key))) }),
  };
}

/**
 * The plan somebody is sent with what was said, in the plan it was cut from, of the problems found in it; whoever said
 * it comes with it, by name alone when nothing else sent is of them.
 *
 * @perf the problems are asked for only where something was said and the reader does not see everything
 */
export function withDismissalsTold(
  seen: GanttPlan,
  { whole, problems }: { readonly whole: GanttPlan; readonly problems: () => readonly Problem[] },
  rights: Rights,
): GanttPlan {
  const { dismissed: said, people } = whole;
  if (said === undefined || isEverythingSeen(rights)) return seen;
  const dismissed = dismissalsOf(said.length === 0 ? [] : problems(), said).filter(tellerOf(rights));
  return withAuthorsNamed({ ...seen, dismissed }, people);
}

/** The decisions that are not in the plan somebody is sent: the server leaves out what they are about by itself. */
export function decisionsUntold({ checks = [], dismissed = [] }: Decisions, seen: Decisions): Required<Decisions> {
  const told = new Set<CheckDecision | Dismissal>([...(seen.checks ?? []), ...(seen.dismissed ?? [])]);
  return { checks: checks.filter((one) => !told.has(one)), dismissed: dismissed.filter((one) => !told.has(one)) };
}
