// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of the invented studio's own project, made when the demo was, commented on and moved through the use case
 * the page calls, each by the person of the studio it names, and then the links between them.
 */
import type { NewTask } from '@vikha/domain';
import { viewerOf, type AuthoredCopy } from './author.ts';
import { DEMO_ASKER } from './demoSources.ts';
import type { OwnTasksService, TaskAsker } from './ownTasks.ts';
import type { Clock, DemoContent, DemoTaskAsked } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What the tasks are made through, the plan that knows their projects, and the clock that says the day. */
interface TaskingSources {
  readonly copy: AuthoredCopy;
  readonly tasks: OwnTasksService;
  readonly plans: PlanService;
  readonly clock: Clock;
}

/** The task things are said on, by its key, and who made it. */
interface SaidOn {
  readonly asker: TaskAsker;
  readonly key: string;
}

/** Say each of these on this task as its person, one in answer to the one before. */
async function say(tasks: OwnTasksService, { asker, key }: SaidOn, said: DemoTaskAsked['said']): Promise<void> {
  let to: string | undefined;
  for (const { by, text } of said) {
    const { comment } = await tasks.comment({ ...asker, by }, key, { text, ...(to === undefined ? {} : { to }) });
    to = comment.id;
  }
}

/** Say the true days of this task's work, where they are not those Vikha counts. */
async function sayDays(tasks: OwnTasksService, { asker, key }: SaidOn, days: DemoTaskAsked['days']): Promise<void> {
  if (days === undefined) return;
  const { comment, ...task } = days;
  await tasks.change(asker, key, { was: {}, task, comment });
}

/** The task as it is asked for, its project and the task over it found by their names among these. */
function named({ task }: DemoTaskAsked, called: ReadonlyMap<string, string>): NewTask {
  const idOf = (name?: string | null): string | null => [...called].find(([one]) => one === name)?.[1] ?? null;
  return { ...task, project: idOf(task.project), parent: idOf(task.parent) };
}

/**
 * Make the demo's own tasks, each with what is said on it, its true days and the status it went on to, and the links
 * between them, for this reason.
 *
 * @remarks
 * Nobody else is in the workspace yet, so what a task was before it went on is not compared.
 *
 * @throws NotFoundError for a task of a project the demo does not have, LinkRefusedError for a link of a task it does not have.
 */
export async function taskDemo(sources: TaskingSources, content: DemoContent, comment: string): Promise<void> {
  const { copy, tasks, plans, clock } = sources;
  const viewer = await viewerOf(copy, DEMO_ASKER);
  const askerBy = (by: string): TaskAsker => ({
    ...{ viewer, by, heldStill: DEMO_ASKER.heldStill },
    again: () => Promise.resolve(viewer),
  });
  const called = new Map((await plans.last()).plan.projects.map(({ name, id }) => [name, id]));
  for (const asked of content.tasks(clock.today())) {
    const asker = askerBy(asked.by);
    const { key } = (await tasks.add(asker, { task: named(asked, called), comment })).item;
    called.set(asked.task.title, key);
    await say(tasks, { asker, key }, asked.said);
    await sayDays(tasks, { asker, key }, asked.days);
    if (asked.moved === null) continue;
    const { state, comment: why } = asked.moved;
    await tasks.change(asker, key, { was: {}, task: { state }, comment: why });
  }
  const keyOf = (title: string): string => called.get(title) ?? title;
  for (const { by, kind, from, to } of content.links) {
    await tasks.links.add(askerBy(by), { link: { kind, from: keyOf(from), to: keyOf(to) }, comment });
  }
}
