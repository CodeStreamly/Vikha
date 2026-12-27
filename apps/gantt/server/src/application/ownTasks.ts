// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a task in a project kept in Vikha, changing one and commenting on one: checked against the tasks as kept at
 * that moment, kept with who, when and why, and answered as the plan shows the task from then on.
 *
 * @security every task, project and person asked for - one the person asking does not see on their plan is told as one
 *   there is none of
 */
import type { CommentAdding, GanttItem, GanttPlan, TaskAdding, TaskChanging } from '@vikha/domain';
import type { OwnTask, TasksHeld } from '../domain/ownTasks.ts';
import { NOT_ON_PLAN, RefusedError } from '../domain/recording.ts';
import { changedTask, madeTask, taskToSave, type TaskSaver } from '../domain/savingTasks.ts';
import { planSeen, type Viewer } from '../domain/seen.ts';
import { TaskChangedError, TaskMovedOnError, TaskUnseenError } from '../domain/taskRefusals.ts';
import { NotFoundError } from './money.ts';
import type { Clock, OwnTasksStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What the tasks are kept with: their store, the plan they are drawn on, the clock, and what their keys start with. */
interface TaskBooks {
  readonly store: OwnTasksStore;
  readonly plans: PlanService;
  readonly clock: Clock;
  readonly prefix: () => Promise<string>;
}

/** Who asks: what they see of the plan, and the person of it a change of theirs is recorded by. */
export interface TaskAsker {
  readonly viewer: Viewer;
  /** Null when the plan names them nowhere. */
  readonly by: string | null;
}

/** The tasks kept in Vikha. */
export class OwnTasksService {
  readonly #books: TaskBooks;

  /** A service over these books. */
  constructor(books: TaskBooks) {
    this.#books = books;
  }

  /**
   * Make the task, once for one id however often it is asked; it as the plan shows it.
   *
   * @throws TaskRefusedError naming the field at fault, RefusedError for one the plan does not name, NotTheirsError for
   *   one they may not make, NotFoundError for a project or a task they do not see; nothing kept.
   */
  async add(asker: TaskAsker, asked: TaskAdding): Promise<GanttItem> {
    const saver = await this.#saver(asker);
    const { store, plans, prefix } = this.#books;
    return this.#saved(asker, () =>
      plans.rebuiltAfter(() =>
        store.make({ prefix, make: (held, key) => madeTask(held, { ...asked, key }, saver), asked: asked.id ?? null }),
      ),
    );
  }

  /**
   * Change the fields asked of the task with this key, one it has or had; it as the plan shows it.
   *
   * @throws TaskChangedError with the task as it is now when a field sent changed since it was read; otherwise as `add`.
   */
  async change(asker: TaskAsker, key: string, asked: TaskChanging): Promise<GanttItem> {
    const { store, plans } = this.#books;
    const saver = await this.#saver(asker);
    return this.#saved(asker, () =>
      plans.rebuiltAfter(async () => {
        const { about } = await store.change((held) => changedTask(held, { ...asked, key }, saver));
        return about;
      }),
    );
  }

  /**
   * Keep the comment on the task with this key; the task as the plan shows it.
   *
   * @throws as `add`; TaskRefusedError for a task a tracker keeps; NotFoundError too when the workspace is no more.
   */
  async comment(asker: TaskAsker, key: string, { text, to }: CommentAdding): Promise<GanttItem> {
    const { store, plans } = this.#books;
    const saver = await this.#saver(asker);
    const { by, at } = saver;
    const find = (held: TasksHeld): OwnTask => taskToSave(held, key, saver);
    return this.#saved(asker, () => plans.rebuiltAfter(() => store.say({ key, find, text, by, at, to })));
  }

  /** The plan as the one asking sees it. */
  async #seen({ viewer }: TaskAsker): Promise<GanttPlan> {
    return planSeen((await this.#books.plans.last()).plan, viewer);
  }

  /**
   * Who saves, now, and what they see.
   *
   * @throws RefusedError when the plan names them nowhere.
   */
  async #saver(asker: TaskAsker): Promise<TaskSaver> {
    const { plans, clock } = this.#books;
    const by = (await plans.last()).plan.people.find(({ id }) => id === asker.by);
    if (by === undefined) throw new RefusedError(NOT_ON_PLAN);
    const { items, projects, people } = await this.#seen(asker);
    const seen = new Map(items.map(({ key, kind }) => [key, kind]));
    const reached = new Set(projects.map(({ id }) => id));
    const sight = {
      isSeen: (key: string) => seen.has(key),
      isElsewhere: (key: string) => seen.has(key) && seen.get(key) === undefined,
      isReached: (project: string | null) => project !== null && reached.has(project),
      people: new Set(people.map(({ id }) => id)),
    };
    return { by: by.id, at: clock.minute(), sight, access: asker.viewer.access };
  }

  /** The task the save was of, as its person sees it on the plan built after it. */
  async #saved(asker: TaskAsker, save: () => Promise<string>): Promise<GanttItem> {
    try {
      return await this.#itemOf(asker, await save());
    } catch (error: unknown) {
      if (error instanceof TaskUnseenError) throw new NotFoundError(error.asked);
      if (error instanceof TaskMovedOnError) throw new TaskChangedError(await this.#itemOf(asker, error.key));
      throw error;
    }
  }

  /**
   * The task called by this key now, as the one asking sees it.
   *
   * @throws NotFoundError when they do not.
   */
  async #itemOf(asker: TaskAsker, key: string): Promise<GanttItem> {
    const item = (await this.#seen(asker)).items.find((one) => one.key === key);
    if (item === undefined) throw new NotFoundError(key);
    return item;
  }
}
