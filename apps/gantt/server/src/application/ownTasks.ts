// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a task in a project kept in Vikha, changing one and commenting on one: checked against the tasks as kept at
 * that moment, kept with who, when and why, and answered as the plan shows the task from then on.
 *
 * @remarks
 * An agent says in words what the page sends by ids: it is looked up over the tasks and the lists held as the save is
 * made.
 *
 * @security every task, project and person asked for - one the person asking does not see on their plan is told as one
 *   there is none of
 */
import type { CommentAdding, GanttItem, GanttPlan, TaskAdding, TaskChanging } from '@vikha/domain';
import type { OwnTask, TasksHeld, TasksWritten } from '../domain/ownTasks.ts';
import { NOT_ON_PLAN, RefusedError } from '../domain/recording.ts';
import { changedTask, madeBy, madeTask, taskToSave, type TaskSaver } from '../domain/savingTasks.ts';
import { planSeen, type Viewer } from '../domain/seen.ts';
import { isItemWhole, type Placed } from '../domain/seenItems.ts';
import { TaskChangedError, TaskMovedOnError, TaskUnseenError } from '../domain/taskRefusals.ts';
import type { KeysBeside } from '../domain/taskNumbers.ts';
import { fieldsMeant, itemCalled, keyMeant, newTaskMeant, type TaskAddingSaid } from '../domain/taskSaid.ts';
import { NotFoundError } from './money.ts';
import type { Clock, OwnTasksStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What the tasks are kept with: their store, the plan they are drawn on, the clock, and what their keys are made beside. */
interface TaskBooks {
  readonly store: OwnTasksStore;
  readonly plans: PlanService;
  readonly clock: Clock;
  readonly keys: () => Promise<KeysBeside>;
}

/** Who asks: what they see of the plan, and the person of it a change of theirs is recorded by. */
export interface TaskAsker {
  readonly viewer: Viewer;
  /** Null when the plan names them nowhere. */
  readonly by: string | null;
  /** The agent that asks for that person; absent when the person does. */
  readonly agent?: string;
}

/** What a making says of itself before the tasks held are known: the id it is asked with, and the task's title. */
interface Making {
  readonly id?: string;
  readonly task: Pick<TaskAdding['task'], 'title'>;
}

/** Why a making is refused whose id another task was made with. */
const ID_GIVEN = 'This id was already given to another task: ask with a new one';

/** What is asked of the tasks, once those held are known. */
type AskedOver<Asked> = (held: TasksHeld) => Asked;

/** What a change keeps, each line of a history signed by the agent that made it, if one did. */
function signedBy(written: TasksWritten, agent: string | undefined): TasksWritten {
  if (agent === undefined) return written;
  return { ...written, lines: written.lines.map((line) => ({ ...line, change: { ...line.change, agent } })) };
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
  add(asker: TaskAsker, asked: TaskAdding): Promise<GanttItem> {
    return this.#made(asker, asked, () => asked);
  }

  /**
   * Make the task said in words, what is left out of its type and its status chosen as the page's form does.
   *
   * @throws as `add`; RefusedError with what there is for a name nothing has.
   */
  async addSaid(asker: TaskAsker, said: TaskAddingSaid): Promise<GanttItem> {
    const seen = await this.#seen(asker);
    return this.#made(asker, said, (held) => ({ ...said, task: newTaskMeant(held, seen, said.task) }));
  }

  /**
   * Change the fields asked of the task with this key, one it has or had; it as the plan shows it.
   *
   * @throws TaskChangedError with the task as it is now when a field sent changed since it was read; otherwise as `add`.
   */
  change(asker: TaskAsker, key: string, asked: TaskChanging): Promise<GanttItem> {
    return this.#changed(asker, key, () => asked);
  }

  /**
   * Change the fields said in words of the task called so, whatever the case of its letters, as it is held at that moment.
   *
   * @throws as `add`; RefusedError with what there is for a name nothing has.
   */
  async changeSaid(asker: TaskAsker, said: string, { task, comment }: Omit<TaskChanging, 'was'>): Promise<GanttItem> {
    const seen = await this.#seen(asker);
    return this.#changed(asker, keyMeant(seen, said), ({ work }) => ({
      was: {},
      task: fieldsMeant(work, seen, task),
      comment,
    }));
  }

  /**
   * The task called by this key now or before, whatever the case of its letters, whole, as the one asking sees it.
   *
   * @throws NotFoundError when they see none.
   */
  async read(asker: Pick<TaskAsker, 'viewer'>, said: string): Promise<GanttItem> {
    const item = itemCalled((await this.#seen(asker)).items, said);
    if (item === undefined) throw new NotFoundError(said);
    return item;
  }

  /**
   * Keep the comment on the task called so, whatever the case of its letters; the task as the plan shows it.
   *
   * @throws as `add`; TaskRefusedError for a task a tracker keeps; NotFoundError too when the workspace is no more.
   */
  async comment(asker: TaskAsker, said: string, { text, to }: CommentAdding): Promise<GanttItem> {
    const { store, plans } = this.#books;
    const key = keyMeant(await this.#seen(asker), said);
    const saver = await this.#saver(asker);
    const { by, at } = saver;
    const find = (held: TasksHeld): OwnTask => taskToSave(held, key, saver);
    return this.#saved(asker, () =>
      plans.rebuiltAfter(() => store.say({ key, find, text, by, at, to, agent: asker.agent })),
    );
  }

  /**
   * Keep the task asked for, once for one id.
   *
   * @throws RefusedError when a task made before with that id is called otherwise or is no more among those they see.
   */
  async #made(asker: TaskAsker, { id, task: { title } }: Making, asked: AskedOver<TaskAdding>): Promise<GanttItem> {
    const saver = await this.#saver(asker);
    const { store, plans } = this.#books;
    const keys = await this.#books.keys();
    const project = (held: TasksHeld): string | null => asked(held).task.project;
    const make = (held: TasksHeld, key: string): TasksWritten => {
      const written = madeTask(held, { ...asked(held), key }, saver);
      return asker.agent === undefined ? written : madeBy(written, asker.agent);
    };
    const key = await this.#kept(asker, () =>
      plans.rebuiltAfter(() => store.make({ keys, project, make, asked: id ?? null })),
    );
    const item = (await this.#seen(asker)).items.find((one) => one.key === key);
    if (item?.title !== title.trim()) throw new RefusedError(ID_GIVEN);
    return item;
  }

  /** Keep the change asked for of the task with this key. */
  async #changed(asker: TaskAsker, key: string, asked: AskedOver<TaskChanging>): Promise<GanttItem> {
    const { store, plans } = this.#books;
    const saver = await this.#saver(asker);
    const keys = await this.#books.keys();
    const change = (held: TasksHeld): TasksWritten =>
      signedBy(changedTask(held, { ...asked(held), key }, saver), asker.agent);
    return this.#saved(asker, () => plans.rebuiltAfter(() => store.change(change, keys)));
  }

  /** The plan as the one asking sees it. */
  async #seen({ viewer }: Pick<TaskAsker, 'viewer'>): Promise<GanttPlan> {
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
    const { rights } = asker.viewer;
    const sight = {
      isSeen: (key: string) => seen.has(key),
      isElsewhere: (key: string) => seen.has(key) && seen.get(key) === undefined,
      isReached: (project: string | null) => project !== null && reached.has(project),
      isWhole: (task: Placed) => isItemWhole(rights, task),
      people: new Set(people.map(({ id }) => id)),
    };
    return { by: by.id, at: clock.minute(), sight, rights };
  }

  /** The task the save was of, as its person sees it on the plan built after it. */
  async #saved(asker: TaskAsker, save: () => Promise<string>): Promise<GanttItem> {
    return this.#itemOf(asker, await this.#kept(asker, save));
  }

  /** The key of the task the save was of, what refuses it said as the one asking is told it. */
  async #kept(asker: TaskAsker, save: () => Promise<string>): Promise<string> {
    try {
      return await save();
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
