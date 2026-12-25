// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom a plan names: those its records are of, and those its histories say changed or decided something.
 *
 * @remarks
 * A project's team, a task's assignee, a procurement's owner and whoever logged hours hold a record. Whoever moved a
 * day, changed or decided anything is only the author of a line: they are named so that the line can say who made it.
 */
import type { GanttPerson, GanttPlan } from './plan.ts';

/** The ids of those the plan's records are of: the projects' teams, assignees, owners and whoever logged hours. */
export function peopleHolding(plan: GanttPlan): Set<string | null> {
  return new Set([
    ...plan.projects.flatMap(({ team }) => team),
    ...plan.items.map(({ assignee }) => assignee),
    ...plan.worklogs.map(({ person }) => person),
    ...(plan.costs ?? []).map(({ owner }) => owner),
  ]);
}

/**
 * The ids of those the plan's histories name: of its tasks, money, projects, time off and people's cards, and whoever
 * decided about its problems.
 */
export function authorsIn(plan: GanttPlan): Set<string | null> {
  const { payments = [], unplaced = [], costs = [], checks = [], dismissed = [] } = plan;
  const cards = plan.people.flatMap(({ card }) => card ?? []);
  const logged = [...payments, ...unplaced, ...costs, ...plan.projects, ...plan.timeOff, ...cards];
  return new Set([
    ...plan.items.flatMap(({ history }) => history.map(({ by }) => by)),
    ...logged.flatMap(({ log = [] }) => log.map(({ by }) => by)),
    ...[...checks, ...dismissed].map(({ by }) => by),
  ]);
}

/**
 * The plan with its own people and, of everybody, whoever else its histories name, each as an author is shown.
 *
 * @remarks
 * One step: an author must be shown with no history of their own, so whom that would name is not looked for.
 *
 * @invariant whoever a history of the plan names is among its people, when everybody holds them.
 */
export function withAuthors(
  plan: GanttPlan,
  everybody: readonly GanttPerson[],
  asAuthor: (person: GanttPerson) => GanttPerson,
): GanttPlan {
  const [own, authors] = [new Map(plan.people.map((one) => [one.id, one])), authorsIn(plan)];
  const people = everybody.flatMap((one) => own.get(one.id) ?? (authors.has(one.id) ? asAuthor(one) : []));
  return { ...plan, people };
}
