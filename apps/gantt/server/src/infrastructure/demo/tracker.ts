// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace's task source: an invented tracker that answers with the studio's tasks, dated from the day the
 * demo was made, and ranks its three projects.
 *
 * @remarks
 * A connector like any other behind `TaskSource` and `Priorities`; its pull reads nothing, so «Refresh» works in the
 * demo. A person is named by their id, so the chart shows the team's own names (`domain/people.ts`). The tasks are
 * `tasks.json` beside it, every name invented (`product.md`), its days counted from the day the demo was made.
 */
import { readFileSync } from 'node:fs';
import type { DateChange, GanttItem, StatusCat, TaskStatus } from '@vikha/domain';
import { z } from 'zod';
import type { Priorities, TaskSource } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import type { LoggedTime, SourcedTask } from '../../domain/tasks.ts';

/** A pair of numbers. */
const PAIR = z.tuple([z.number().int(), z.number().int()]);

/** What a task carries besides its columns: a subtask's estimate and spent hours, its links, labels and moves. */
const MORE = z.strictObject({
  hours: PAIR.optional(),
  blocks: z.array(z.string()).optional(),
  labels: z.array(z.string()).optional(),
  /** Its due day before the PM moved it, and the day it was moved. */
  moved: PAIR.optional(),
  /** Blocked: since which day, and why. */
  blocked: z.tuple([z.number().int(), z.string()]).optional(),
});

/** A task's row: key, type, title, project (a subtask's comes from its parent), parent, start, due, status, assignee. */
const CELLS = z
  .tuple([
    z.string(),
    z.enum(['epic', 'story', 'task', 'bug', 'subtask']),
    z.string(),
    z.string().nullable(),
    z.string().nullable(),
    z.number().int(),
    z.number().int(),
    z.enum(['To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled']),
    z.string().nullable(),
  ])
  .rest(MORE);

/** A task's cells as the file holds them. */
type Cells = z.infer<typeof CELLS>;

/** A task of the invented tracker, its days counted from the day the demo was made. */
type DemoRow = z.infer<typeof MORE> &
  Record<'key' | 'title', string> &
  Record<'project' | 'parent' | 'assignee', string | null> &
  Record<'start' | 'due', number> & { type: Cells[1]; status: Cells[7] };

/** The task its cells describe. */
function rowOf([key, type, title, project, parent, start, due, status, assignee, more]: Cells): DemoRow {
  return { ...more, key, type, title, project, parent, start, due, status, assignee };
}

/** A task's row, read into the task it describes. */
const ROW = CELLS.transform(rowOf);

/** The invented tracker: its PM, the projects' ranks and the tasks. */
const STUDIO_TASKS = z.strictObject({
  pm: z.string(),
  priorities: z.record(z.string(), z.number()),
  columns: z.string(),
  tasks: z.array(ROW),
});

/** The invented tracker as `tasks.json` holds it. */
type StudioTasks = z.infer<typeof STUDIO_TASKS>;

/** The file read once, on first use. */
let read: StudioTasks | undefined;

/** The invented tracker's file, checked. */
export function studioTasks(): StudioTasks {
  read ??= STUDIO_TASKS.parse(JSON.parse(readFileSync(new URL('tasks.json', import.meta.url), 'utf8')));
  return read;
}

/** A status's category. */
const CATEGORY: Readonly<Record<TaskStatus, StatusCat>> = {
  'To Do': 'todo',
  'In Progress': 'progress',
  'In Review': 'progress',
  Blocked: 'progress',
  Done: 'done',
  Canceled: 'done',
};

/** A task whose title ends so is level of effort (only epics are named so): drawn as a band, not a deadline. */
const LOE_MARK = ' — LOE';

/** Seconds in an hour. */
const HOUR = 3600;

/** Whether the day is a Saturday or a Sunday. */
function isWeekend(iso: string): boolean {
  const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** The working days from `from` to `to`, both included. */
function workingDays(from: string, to: string): string[] {
  const days: string[] = [];
  for (let at = from; at <= to; at = addDays(at, 1)) if (!isWeekend(at)) days.push(at);
  return days;
}

/** A subtask's spent hours spread evenly over its working days up to the day before the demo was made. */
function logged(task: DemoRow, made: string): LoggedTime[] {
  const spent = task.hours?.[1] ?? 0;
  const days = workingDays(addDays(made, task.start), addDays(made, Math.min(task.due, -1)));
  if (spent === 0) return [];
  const each = Math.floor((spent * HOUR) / days.length);
  const rest = spent * HOUR - each * days.length;
  return days.map((date, index) => ({ person: task.assignee, date, seconds: index === 0 ? each + rest : each }));
}

/** The due day's move, as its history keeps it. */
function history(task: DemoRow, made: string): DateChange[] {
  if (task.moved === undefined) return [];
  const [before, on] = task.moved;
  const by = studioTasks().pm;
  return [{ field: 'due', from: addDays(made, before), to: addDays(made, task.due), by, at: addDays(made, on) }];
}

/** The marks a task carries: level of effort, an invoice to send, why it is blocked. */
function marks(task: DemoRow, made: string): Partial<GanttItem> {
  const out: Partial<GanttItem> = {};
  if (task.title.endsWith(LOE_MARK)) out.loe = true;
  if (task.labels?.includes('invoice') === true) out.invoice = true;
  if (task.blocked !== undefined) {
    out.blockedSince = addDays(made, task.blocked[0]);
    out.blockedNote = task.blocked[1];
  }
  return out;
}

/** The item the chart draws for this task. */
function itemOf(task: DemoRow, made: string): GanttItem {
  const isDone = CATEGORY[task.status] === 'done';
  return {
    key: task.key,
    type: task.type,
    title: task.title,
    project: null,
    parent: task.parent,
    epic: null,
    start: addDays(made, task.start),
    due: addDays(made, task.due),
    status: task.status,
    cat: CATEGORY[task.status],
    assignee: task.assignee,
    estimate: task.hours?.[0] ?? null,
    spent: task.hours?.[1] ?? null,
    blocks: [...(task.blocks ?? [])],
    created: addDays(made, Math.min(task.start, 0) - 7),
    closed: isDone ? addDays(made, task.due) : null,
    history: history(task, made),
    labels: [...(task.labels ?? [])],
    ...marks(task, made),
  };
}

/** The invented tracker's tasks, dated from the day the demo was made. */
export function demoTasks(made: string): SourcedTask[] {
  return studioTasks().tasks.map((task) => ({
    item: itemOf(task, made),
    project: task.project,
    people: task.assignee === null ? [] : [{ id: task.assignee, name: task.assignee }],
    logged: logged(task, made),
  }));
}

/** The invented tracker of a demo made on this day. */
export class DemoTracker implements TaskSource, Priorities {
  readonly #made: string;
  readonly #now: () => string;

  /** The tracker of a demo made on `made`; `now` is the minute it is read at (`2026-12-18T09:30`). */
  constructor(made: string, now: () => string) {
    this.#made = made;
    this.#now = now;
  }

  /** Nothing to fetch: the tasks are invented. */
  pull(): Promise<void> {
    return Promise.resolve();
  }

  /** Every task. */
  tasks(): Promise<SourcedTask[]> {
    return Promise.resolve(demoTasks(this.#made));
  }

  /** Now: it is read whenever it is asked. */
  pulledAt(): Promise<string> {
    return Promise.resolve(this.#now());
  }

  /** The website first, then the app, then the data platform. */
  read(): Promise<Record<string, number>> {
    return Promise.resolve({ ...studioTasks().priorities });
  }
}
