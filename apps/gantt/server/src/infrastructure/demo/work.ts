// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's work as its tracker shows it on a day: every project that starts within six months of it, each
 * task done, under way or to do by that day, what blocks what, and the hours logged on the working days before it.
 *
 * @remarks
 * A milestone blocks the next one, a task the ones that start after it ends; one task under way stands blocked by a
 * task the plan does not hold, so both kinds of blocker show in a fresh copy. It moves on as the days do, so its hours
 * are logged as any other's: a day already read never changes.
 * The week before someone's time off they hand their work over on the project under way, a week and a half of work
 * in one week, so the load shows the rush before a holiday. Hours are spread evenly over a task's working days,
 * skipping the person's time off.
 */
import type { GanttItem, StatusCat, TaskStatus } from '@vikha/domain';
import { addDays } from '../../domain/days.ts';
import type { Beginning, LoggedTime, SourcedTask } from '../../domain/tasks.ts';
import { ahead, workingDays } from './calendar.ts';
import { timeOffUntil, type DemoAway } from './people.ts';
import { HAND_OVER_FROM, projectsUntil, type DemoProject, type DemoTask } from './projects.ts';
import { studioFile } from './sources.ts';

/** How many weeks of work the week before a holiday holds: half a week more than the person's norm. */
const RUSH = 1.5;

/** The task that holds another up from outside: of another of the tracker's projects, so only its key is known. */
const OUTSIDE = 'LEGAL-14';

/** How many days after its first day a task that waits for one outside is blocked. */
const BLOCKED_AFTER = 2;

/** Seconds in an hour. */
const HOUR = 3600;

/** A status's category. */
const CATEGORY: Readonly<Record<TaskStatus, StatusCat>> = {
  'To Do': 'todo',
  'In Progress': 'progress',
  'In Review': 'progress',
  Blocked: 'progress',
  Done: 'done',
  Canceled: 'done',
};

/** A task's status on the day: done once its last day has passed, under way from its first. */
function statusOn(task: Pick<DemoTask, 'start' | 'due'>, today: string): TaskStatus {
  if (task.due < today) return 'Done';
  return task.start <= today ? 'In Progress' : 'To Do';
}

/** The day a task that waits for one outside is blocked since. */
function blockedSince(task: DemoTask): string {
  return addDays(task.start, BLOCKED_AFTER);
}

/** The task that waits on the day for one outside: of those open and begun long enough ago, the last of the last project. */
function waitingOn(projects: readonly DemoProject[], today: string): DemoTask | undefined {
  return projects
    .flatMap((project) => project.milestones.flatMap(({ tasks }) => tasks))
    .findLast((task) => !task.isInvoice && blockedSince(task) <= today && today <= task.due);
}

/** The keys of a milestone's tasks that wait for this one: each for the last before it that ends before it starts. */
function heldBy(task: DemoTask, tasks: readonly DemoTask[]): string[] {
  const awaited = (one: DemoTask): DemoTask | undefined => tasks.findLast((other) => other.due < one.start);
  return tasks.filter((one) => awaited(one) === task).map(({ key }) => key);
}

/**
 * The project under way when a person's time off is a week away: the last one started by then, which a new project a
 * month or two after the last, each lasting four months or more, keeps under way.
 */
function projectBefore(projects: readonly DemoProject[], away: DemoAway): DemoProject | undefined {
  const day = addDays(away.from, -7);
  return projects.findLast((project) => project.start <= day);
}

/** The hand-over tasks before each time off, by the project they fall in; none for the PM's seat. */
function handOvers(projects: readonly DemoProject[], aways: readonly DemoAway[]): Map<number, DemoTask[]> {
  const out = new Map<number, DemoTask[]>();
  for (const away of aways) {
    const week = away.weekHours;
    if (week === null) continue;
    const project = projectBefore(projects, away);
    if (project === undefined) continue;
    const held = out.get(project.number) ?? [];
    const key = `DEMO-${String(project.number * 100 + HAND_OVER_FROM + held.length + 1)}`;
    const days = { start: addDays(away.from, -7), due: addDays(away.from, -3) };
    const base = { key, title: 'Hand-over before time off', assignee: away.person, ...days };
    const rush = Math.round(week * RUSH);
    out.set(project.number, [...held, { ...base, estimate: rush, hours: rush, isInvoice: false }]);
  }
  return out;
}

/** The hours a task takes, spread over its working days away from time off, logged on those before today. */
function logged(task: DemoTask, aways: readonly DemoAway[], today: string): LoggedTime[] {
  const own = aways.filter((away) => away.person === task.assignee);
  const days = workingDays(task.start, task.due).filter((day) => !own.some((a) => a.from <= day && day <= a.to));
  const each = Math.floor((task.hours * HOUR) / days.length);
  const rest = task.hours * HOUR - each * days.length;
  return days
    .filter((day) => day < today)
    .map((date, index) => ({ person: task.assignee, date, seconds: index === 0 ? each + rest : each }));
}

/** The days a task or an epic is planned for, and its status on the day it is read. */
interface Standing {
  readonly start: string;
  readonly due: string;
  readonly status: TaskStatus;
}

/** The day a task or an epic was made: a week before its first. */
function madeOn({ start }: Pick<Standing, 'start'>): string {
  return addDays(start, -7);
}

/** How its work began: made to be done, taken on its first day and closed on its last, as far as that has come. */
function beginningOf({ start, due, status }: Standing): Beginning {
  const taken = { on: start, from: 'todo', to: 'progress' } as const;
  const closed = { on: due, from: 'progress', to: 'done' } as const;
  const moves = { todo: [], progress: [taken], done: [taken, closed] }[CATEGORY[status]];
  return { made: madeOn({ start }), madeAs: 'todo', moves, said: null };
}

/** The item a task or an epic is drawn as. */
function itemOf(
  shape: Pick<GanttItem, 'key' | 'type' | 'title' | 'parent' | 'assignee' | 'estimate'>,
  days: Standing,
): SourcedTask['item'] {
  const isDone = CATEGORY[days.status] === 'done';
  const base = { ...shape, project: null, epic: null, start: days.start, due: days.due, status: days.status };
  const more = { blocks: [], created: madeOn(days), closed: isDone ? days.due : null, history: [] };
  return { ...base, cat: CATEGORY[days.status], spent: null, ...more, labels: [] };
}

/** The day the work is read on, who is away, and the task that waits for one outside. */
interface OnDay {
  readonly today: string;
  readonly aways: readonly DemoAway[];
  readonly waiting: DemoTask | undefined;
}

/** A task of the project as the tracker answers it on the day, under its epic and with the tasks it holds up. */
function taskOn(task: DemoTask, at: Pick<GanttItem, 'parent' | 'blocks'>, on: OnDay): SourcedTask {
  const isWaiting = task === on.waiting;
  const time = logged(task, on.aways, on.today);
  const shape = { key: task.key, type: 'task' as const, title: task.title, parent: at.parent, assignee: task.assignee };
  const status = isWaiting ? 'Blocked' : statusOn(task, on.today);
  const standing = { ...task, status };
  const item = { ...itemOf({ ...shape, estimate: task.estimate }, standing), blocks: at.blocks };
  const spent = Math.round(time.reduce((sum, one) => sum + one.seconds, 0) / 360) / 10;
  const marks = task.isInvoice ? { invoice: true, labels: ['invoice'] } : {};
  const held = isWaiting ? { blockedBy: [OUTSIDE], blockedSince: blockedSince(task) } : {};
  const people = [{ id: task.assignee, name: task.assignee }];
  const own = { project: null, people, logged: time, beginning: beginningOf(standing) };
  return { item: { ...item, spent, ...marks, ...held }, ...own };
}

/** A project's epics and tasks as the tracker answers them on the day, its hand-overs under no epic. */
function projectOn(project: DemoProject, more: readonly DemoTask[], on: OnDay): SourcedTask[] {
  const seat = studioFile().seat;
  const epics = project.milestones.flatMap((milestone, at) => {
    const shape = { key: milestone.key, type: 'epic' as const, title: milestone.title, parent: null, assignee: seat };
    const standing = { ...milestone, status: statusOn(milestone, on.today) };
    const item = itemOf({ ...shape, estimate: null }, standing);
    const blocks = project.milestones.slice(at + 1, at + 2).map(({ key }) => key);
    const own = { project: project.name, people: [], logged: [], beginning: beginningOf(standing) };
    const epic = { item: { ...item, blocks }, ...own };
    const { key: parent, tasks } = milestone;
    return [epic, ...tasks.map((task) => taskOn(task, { parent, blocks: heldBy(task, tasks) }, on))];
  });
  const handed = more.map((task) => ({ ...taskOn(task, { parent: null, blocks: [] }, on), project: project.name }));
  return [...epics, ...handed];
}

/** Every task of the studio as its tracker answers on this day, up to six months ahead. */
export function workOn(today: string): SourcedTask[] {
  const until = ahead(today);
  const projects = projectsUntil(until);
  const aways = timeOffUntil(until);
  const handed = handOvers(projects, aways);
  const on = { today, aways, waiting: waitingOn(projects, today) };
  return projects.flatMap((project) => projectOn(project, handed.get(project.number) ?? [], on));
}

/** The projects shown on the day, ranked: the latest started first, ten points down by two, none below one. */
export function ranksOn(today: string): Record<string, number> {
  const projects = projectsUntil(ahead(today)).filter((project) => project.end >= today);
  return Object.fromEntries(projects.toReversed().map((project, index) => [project.name, Math.max(10 - 2 * index, 1)]));
}
