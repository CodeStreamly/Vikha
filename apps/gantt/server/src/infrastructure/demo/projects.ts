// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's projects: one starts in its first month and another every month or two after, each for
 * an invented client, of a kind from the pools, with its milestones and tasks laid out from its first Monday.
 *
 * @remarks
 * A project is made from its start month's seed alone, so the projects of the past never change when more months
 * are shown. Each milestone ends with the PM's task that sends its invoice. A task's key is `DEMO-` and the project's
 * number times a hundred plus the task's number within the project.
 */
import type { Faker } from '@faker-js/faker';
import { addDays } from '../../domain/days.ts';
import { earlier, lastWorkingDay, monthOf, monthStart, mondayFrom } from './calendar.ts';
import { companyName, SEEDS, seeded } from './random.ts';
import { projectKinds, studioFile, type ProjectKind, type Role } from './sources.ts';

/** A task of a project, laid out: its key, title, who does it, its days, estimate and the hours it will take. */
export interface DemoTask {
  readonly key: string;
  readonly title: string;
  readonly assignee: string;
  readonly start: string;
  readonly due: string;
  readonly estimate: number;
  readonly hours: number;
  readonly isInvoice: boolean;
}

/** A milestone of a project: its epic's key, title, days, and its tasks. */
interface DemoMilestone {
  readonly key: string;
  readonly title: string;
  readonly start: string;
  readonly due: string;
  readonly tasks: readonly DemoTask[];
}

/** A project of the studio, from its first day to its last milestone's. */
export interface DemoProject {
  readonly number: number;
  readonly name: string;
  readonly kind: ProjectKind;
  readonly client: string;
  /** The client's currency and its planning rate to USD. */
  readonly currency: string;
  readonly rate: number;
  readonly start: string;
  readonly end: string;
  readonly milestones: readonly DemoMilestone[];
}

/** A task as its pool gives it: title, role and hours. */
type PoolTask = ProjectKind[1][number][2][number];

/** The task numbers within a project: its epics and tasks come first, the hand-overs before time off from here. */
export const HAND_OVER_FROM = 80;

/** The months a project starts in, from the first, up to the one given, each a month or two after the last. */
function startMonths(last: number): number[] {
  const months: number[] = [];
  for (let month = 0; month <= last; month += seeded(month, SEEDS.project, 1).number.int({ min: 1, max: 2 })) {
    months.push(month);
  }
  return months;
}

/** The studio's people who do this role; the PM's seat for the PM's work. */
function peopleFor(role: Role): string[] {
  const people = studioFile().people.filter((person) => person[4] === role);
  return people.map(([id]) => id);
}

/** What lays out a project's tasks: its Faker, its number, and the next task's number. */
interface Laying {
  readonly faker: Faker;
  readonly number: number;
  next: number;
}

/** The next key of the project. */
function keyOf(laying: Laying): string {
  laying.next += 1;
  return `DEMO-${String(laying.number * 100 + laying.next)}`;
}

/** The tasks of a milestone from `start` to `due`, each starting a step after the last and lasting two steps, cut at `due`. */
function tasksOf(laying: Laying, pool: readonly PoolTask[], days: readonly [string, string]): DemoTask[] {
  const [start, due] = days;
  const length = Math.round((Date.parse(due) - Date.parse(start)) / 86_400_000) + 1;
  const step = Math.floor(length / (pool.length + 1));
  return pool.map(([title, role, hours], index) => {
    const first = mondayFrom(addDays(start, index * step));
    const estimate = Math.round(hours * studioFile().effort * laying.faker.number.float({ min: 0.85, max: 1.2 }));
    return {
      key: keyOf(laying),
      title,
      assignee: laying.faker.helpers.arrayElement(peopleFor(role)),
      start: first,
      due: earlier(lastWorkingDay(addDays(first, 2 * step)), due),
      estimate,
      hours: Math.round(estimate * laying.faker.number.float({ min: 0.8, max: 1.3 })),
      isInvoice: false,
    };
  });
}

/** The PM's task that sends a milestone's invoice, on its last day. */
function invoiceTask(laying: Laying, title: string, due: string): DemoTask {
  const seat = studioFile().seat;
  const base = { title: `Send the invoice for ${title}`, assignee: seat, start: due, due };
  return { key: keyOf(laying), ...base, estimate: 1, hours: 1, isInvoice: true };
}

/** The milestones of a kind laid out one after another from the start, stretched by the project's own pace, and the last one's day. */
function milestonesOf(laying: Laying, kind: ProjectKind, start: string): readonly [DemoMilestone[], string] {
  const pace = laying.faker.number.float({ min: 1, max: 1.25 });
  let [at, end] = [start, start];
  const milestones = kind[1].map(([title, weeks, pool]) => {
    const key = keyOf(laying);
    const due = lastWorkingDay(addDays(at, Math.round(weeks * 7 * pace) - 1));
    const tasks = tasksOf(laying, pool, [at, due]);
    const milestone = { key, title, start: at, due, tasks: [...tasks, invoiceTask(laying, title, due)] };
    [at, end] = [mondayFrom(addDays(due, 1)), due];
    return milestone;
  });
  return [milestones, end];
}

/** The project that starts in this month, the `number`th of the studio. */
function projectOf(month: number, number: number): DemoProject {
  const faker = seeded(month, SEEDS.project);
  const kind = faker.helpers.arrayElement(projectKinds());
  const client = companyName(faker);
  const [currency, rate] = faker.helpers.arrayElement(Object.entries(studioFile().rates));
  const start = mondayFrom(addDays(monthStart(month), faker.number.int({ min: 0, max: 9 })));
  const [milestones, end] = milestonesOf({ faker, number, next: 0 }, kind, start);
  return { number, name: `${client} — ${kind[0]}`, kind, client, currency, rate, start, end, milestones };
}

/** Every project of the studio that starts on or before the day, in the order they start. */
export function projectsUntil(day: string): DemoProject[] {
  return startMonths(monthOf(day))
    .map((month, index) => projectOf(month, index + 1))
    .filter((project) => project.start <= day);
}
