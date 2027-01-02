// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a task in a project kept in Vikha, changing one and commenting on one: checked against the tasks as kept at
 * that moment, kept with who, when and why, and answered as the plan shows the task from then on.
 *
 * @remarks
 * An agent says in words what the page sends by ids: it is looked up over the tasks, the lists and the plan held as the
 * save is made. A save kept is answered by what its person sees by then, which may be nothing of the task.
 *
 * @security every task, project and person asked for - one the person asking does not see on their plan is told as one
 *   there is none of
 */
import type { CommentAdding, GanttItem, GanttPlan, ItemComment, TaskAdding, TaskChanging } from '@vikha/domain';
import { fieldsSaved, type FieldSaved, type Save } from '../domain/fieldsSaved.ts';
import { linksRead, type LinkRead } from '../domain/linksOfTask.ts';
import { linksTold, type LinksTold } from '../domain/linksTold.ts';
import type { OwnTask, TasksHeld, TasksWritten } from '../domain/ownTasks.ts';
import { RefusedError } from '../domain/recording.ts';
import { withLinks, type LinksSaid } from '../domain/savingLinks.ts';
import { signedBy } from '../domain/signingChanges.ts';
import { changedTask, madeBy, madeTask, taskToSave } from '../domain/savingTasks.ts';
import {
  fieldsMeant,
  itemCalled,
  keyMeant,
  linksMeant,
  newTaskMeant,
  type TaskAddingSaid,
} from '../domain/taskSaid.ts';
import { afterKept } from './afterSave.ts';
import { TaskLinksService } from './taskLinks.ts';
import { taskSeen, TaskSaves, type TaskAsker, type TaskBooks, type TaskReader } from './taskSaves.ts';

export type { TaskAsker } from './taskSaves.ts';

/** A task kept: it as the plan shows it from then on, and what the save did with its links, when it was asked to. */
export interface TaskKept {
  readonly item: GanttItem;
  readonly linked?: LinksTold;
}

/** A task changed: it, and the fields of it that very save changed. */
export interface TaskSaved extends TaskKept {
  readonly fields: readonly FieldSaved[];
}

/** A task read: it as the plan shows it, and its links in words. */
export interface TaskRead {
  readonly item: GanttItem;
  readonly links: readonly LinkRead[];
}

/** A task commented on: it as the plan shows it from then on, and the comment kept. */
export interface TaskCommented {
  readonly item: GanttItem;
  readonly comment: Pick<ItemComment, 'id' | 'at'> & { readonly to: string | null };
}

/** What a making says of itself before the tasks held are known: the id it is asked with, and the task's title. */
interface Making {
  readonly id?: string | undefined;
  readonly task: Pick<TaskAdding['task'], 'title'>;
}

/** Why a making is refused whose id another task was made with. */
const ID_GIVEN = 'This id was already given to another task: ask with a new one';

/** What is asked of the tasks, once those held and the plan its person sees are known. */
type AskedOver<Asked> = (held: TasksHeld, seen: GanttPlan) => Asked;

/** What a save kept, and what it was asked of links. */
interface LinksDone extends LinksSaid {
  readonly written: TasksWritten;
}

/** What the save of the task called so now did with its links; nothing when it was asked nothing of them. */
function linkedIn(seen: GanttPlan, { written, links }: LinksDone, now: string): Pick<TaskKept, 'linked'> {
  return links === undefined ? {} : { linked: linksTold(seen, written, { now, gone: links.remove ?? [] }) };
}

/** A change of the task with this key. */
interface ChangeOf extends TaskChanging, LinksSaid {
  readonly key: string;
}

/** A task to make, with its links. */
type AddingOf = TaskAdding & LinksSaid;

/** The tasks kept in Vikha. */
export class OwnTasksService {
  /** The links between them, one at a time. */
  readonly links: TaskLinksService;
  readonly #books: TaskBooks;
  readonly #saves: TaskSaves;

  /** A service over these books. */
  constructor(books: TaskBooks) {
    this.#books = books;
    this.#saves = new TaskSaves(books);
    this.links = new TaskLinksService(books);
  }

  /**
   * Make the task, once for one id however often it is asked; it as the plan shows it.
   *
   * @throws TaskRefusedError naming the field at fault, RefusedError for one the plan does not name, NotTheirsError for
   *   one they may not make, NotFoundError for a project or a task they do not see, NoLongerInError for one whose place
   *   changed before it was written; nothing kept. Once it is kept, NoLongerInError or NotFoundError for one who sees it
   *   no more by the time it is answered.
   */
  add(asker: TaskAsker, asked: AddingOf): Promise<TaskKept> {
    return this.#made(asker, asked, () => asked);
  }

  /**
   * Make the task said in words, what is left out of its type and its status chosen as the page's form does.
   *
   * @throws as `add`; RefusedError with what there is for a name nothing has.
   */
  addSaid(asker: TaskAsker, { links, ...said }: TaskAddingSaid & LinksSaid): Promise<TaskKept> {
    return this.#made(asker, said, (held, seen) => ({
      ...{ ...said, task: newTaskMeant(held, seen, said.task) },
      links: links && linksMeant(seen, links),
    }));
  }

  /**
   * Change the fields asked of the task with this key, one it has or had; it as the plan shows it.
   *
   * @throws TaskChangedError with the task as it is now when a field sent changed since it was read; otherwise as `add`.
   */
  change(asker: TaskAsker, key: string, asked: TaskChanging & LinksSaid): Promise<TaskSaved> {
    return this.#changed(asker, () => ({ ...asked, key }));
  }

  /**
   * Change the fields said in words of the task called so, whatever the case of its letters, as it is held at that
   * moment; it with the fields that changed.
   *
   * @throws as `add`; RefusedError with what there is for a name nothing has.
   */
  changeSaid(
    asker: TaskAsker,
    said: string,
    { task, comment, links }: Omit<TaskChanging, 'was'> & LinksSaid,
  ): Promise<TaskSaved> {
    return this.#changed(asker, ({ work }, seen) => {
      const project = itemCalled(seen.items, said)?.project ?? null;
      return {
        ...{ key: keyMeant(seen, said), was: {}, task: fieldsMeant({ work, project }, seen, task), comment },
        links: links && linksMeant(seen, links),
      };
    });
  }

  /**
   * The task called by this key now or before, whatever the case of its letters, whole with its links, as the one asking
   * sees it once the plan has come.
   *
   * @throws NotFoundError when they see none; what asking again throws.
   */
  async read(reader: TaskReader, said: string): Promise<TaskRead> {
    const seen = await this.#saves.seen(reader);
    const item = taskSeen(seen, said);
    return { item, links: linksRead(seen, item.key) };
  }

  /**
   * Keep the comment on the task called so, whatever the case of its letters; the task with what was kept.
   *
   * @throws as `add`; TaskRefusedError for a task a tracker keeps; NotFoundError too when the workspace is no more.
   */
  async comment(asker: TaskAsker, said: string, { text, to }: CommentAdding): Promise<TaskCommented> {
    const { key, ...comment } = await this.#saves.kept(asker, async ({ saver, seen }) => {
      const called = keyMeant(seen, said);
      const { by, at } = saver;
      const find = (held: TasksHeld): OwnTask => taskToSave(held, called, saver);
      return { ...(await this.#books.store.say({ key: called, find, text, by, at, to, agent: asker.agent })), at };
    });
    return { item: taskSeen(await afterKept(() => this.#saves.seen(asker)), key), comment };
  }

  /**
   * Keep the task asked for, once for one id.
   *
   * @throws RefusedError when a task made before with that id is called otherwise or is no more among those they see.
   */
  async #made(asker: TaskAsker, { id, task: { title } }: Making, asked: AskedOver<AddingOf>): Promise<TaskKept> {
    const { store } = this.#books;
    const keys = await this.#books.keys();
    const made = new Map<string, LinksDone>();
    const key = await this.#saves.kept(asker, ({ saver, seen }) => {
      const project = (held: TasksHeld): string | null => asked(held, seen).task.project;
      const make = (held: TasksHeld, given: string, fresh: () => string): TasksWritten => {
        const asking = asked(held, seen);
        const form = madeTask(held, { ...asking, key: given }, saver);
        const written = madeBy(withLinks({ held, written: form, saver, fresh }, asking), asker.agent);
        made.set(given, { written, links: asking.links });
        return written;
      };
      return store.make({ keys, project, make, asked: id ?? null });
    });
    const seen = await afterKept(() => this.#saves.seen(asker));
    const done = made.get(key);
    if (done !== undefined) return { item: taskSeen(seen, key), ...linkedIn(seen, done, key) };
    const item = seen.items.find((one) => one.key === key);
    if (item?.title !== title.trim()) throw new RefusedError(ID_GIVEN);
    return { item };
  }

  /** Keep the change asked for; the task as the plan shows it from then on, and the fields that very save changed. */
  async #changed(asker: TaskAsker, asked: AskedOver<ChangeOf>): Promise<TaskSaved> {
    const keys = await this.#books.keys();
    const saves: (Save & LinksDone)[] = [];
    const now = await this.#saves.kept(asker, ({ saver, seen: shown }) =>
      this.#books.store.change((held, fresh) => {
        const asking = asked(held, shown);
        const form = changedTask(held, asking, saver);
        const written = signedBy(withLinks({ held, written: form, saver, fresh }, asking), asker.agent);
        saves.push({ held, written, asked: asking.task, links: asking.links });
        return written;
      }, keys),
    );
    const seen = await afterKept(() => this.#saves.seen(asker));
    return {
      item: taskSeen(seen, now),
      fields: saves.flatMap((save) => fieldsSaved(save, now)),
      ...saves.map((save) => linkedIn(seen, save, now))[0],
    };
  }
}
