// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making, changing and commenting on a task kept in Vikha: the saves of GanttApp's task window and of its board
 * (GanttApp's onItemSave).
 *
 * @remarks
 * GanttApp hands a task back whole, so what changed is told by the version of the task the person changed
 * (`taskVersions.ts`). A change somebody else made to another field is then neither sent back nor undone, and one made
 * to the same field is refused by the server.
 */
import { canonical, Serial, type CommentAdding, type TaskAdding, type TaskChanging } from '@vikha/domain';
import { ComingLaterError } from './comingLater.ts';
import type { Opened, Refreshed } from './loadPlan.ts';
import { commentAdding, taskAdding, taskChanging, type WindowTask, type WindowTaskChange } from './ownTaskChange.ts';
import { ConflictError, RequestRefusedError } from './ports.ts';
import { TaskVersions } from './taskVersions.ts';

/** A task to make, with the id of this one making: asked again with it, the server answers the task already made. */
export type TaskMaking = TaskAdding & { readonly id: string };

/**
 * The tasks kept in Vikha, at the server.
 *
 * @remarks
 * Each request resolves to the task as kept, with its key, its history and its comments. Each rejects with a
 * {@link TaskChangedError} when a field is no longer what the page read, with a {@link TaskRefusedError} when a field
 * cannot be kept, with a {@link LostAnswerError} when it is not known whether it was kept, else with the reason to show.
 */
export interface OwnTasksStore {
  /** An id for one making of a task, given by nobody else. */
  newId(): string;
  add(asked: TaskMaking): Promise<WindowTask>;
  change(key: string, asked: TaskChanging): Promise<WindowTask>;
  comment(key: string, asked: CommentAdding): Promise<WindowTask>;
}

/** A task refused for one field of its form. */
export class TaskRefusedError extends RequestRefusedError {
  /** The field, by its name in the form's draft. */
  readonly field: string;
  /** What is wrong with it, for whoever has words of their own for it. */
  readonly kind: string;
  override readonly name = 'TaskRefusedError';

  constructor(field: string, kind: string, message: string) {
    super(message);
    this.field = field;
    this.kind = kind;
  }
}

/** A task somebody else changed meanwhile, with the task as it is now. */
export class TaskChangedError extends ConflictError {
  readonly task: WindowTask;

  constructor(message: string, task: WindowTask) {
    super(message);
    this.task = task;
  }
}

/** A save with no answer, or with one that does not say whether it was kept. */
export class LostAnswerError extends Error {
  override readonly name = 'LostAnswerError';
  /** The request's id in the server's log, as a problem reported from the page tells it; null when none came. */
  readonly code: string | null;

  constructor(
    message: string,
    { cause, code = null }: { readonly cause?: unknown; readonly code?: string | null } = {},
  ) {
    super(message, { cause });
    this.code = code;
  }
}

/** What a change is refused with when the page does not hold the version it was made over. */
const GONE = 'The task changed since this page read it';

/** Why a task is not moved to another project. */
const NO_MOVE = 'Vikha cannot move a task to another project yet';

/** The tasks the page shows, and the changes made to them: those of one task one after another, as are the new ones. */
export class OwnTasksKeeper {
  readonly #store: OwnTasksStore;
  readonly #versions = new TaskVersions();
  readonly #making = new Serial();
  /** The saves of each task saved here, by its key. */
  readonly #saving = new Map<string, Serial>();
  /** What each task of a refused save was made over, by the task GanttApp made of it. */
  readonly #refused = new WeakMap<WindowTask, WindowTask>();
  /**
   * The id of each making whose answer was lost, by what was asked.
   *
   * @remarks
   * Forgotten once a new plan is heard: the task stands on the page then, and the same words are another task. A form
   * opened as a page stays open over a new plan, so pressed again there it makes a second task.
   */
  readonly #lost = new Map<string, string>();
  /** The last save sent, another object for each, and how many have no answer: what is read around one may be older. */
  #sent = {};
  #waiting = 0;

  /** A keeper over the store; no task is shown yet. */
  constructor(store: OwnTasksStore) {
    this.#store = store;
  }

  /** Hear what plan is drawn anew. */
  show(opened: Opened | 'loading'): void {
    if (opened !== 'loading' && opened.plan !== null) this.#hearPlan(opened.plan.items);
  }

  /** The plan GanttApp refreshes to, its tasks heard on their way there. */
  async refreshed(pulling: Promise<Refreshed>): Promise<Refreshed> {
    const refreshed = await pulling;
    this.#hearPlan(refreshed.data.items);
    return refreshed;
  }

  #hearPlan(tasks: readonly WindowTask[]): void {
    this.#versions.hearAll(tasks);
    this.#lost.clear();
  }

  /**
   * Wait until the saves asked before are over, as the plan is about to be read again.
   *
   * @remarks
   * What it answers tells whether a task was saved since, or was still being saved in another line: a plan read
   * meanwhile may be from before that save, and shown it would take the change off the page.
   */
  async settled(): Promise<() => boolean> {
    await Promise.all([this.#making, ...this.#saving.values()].map((line) => line.run(() => Promise.resolve())));
    const [sent, isSaving] = [this.#sent, this.#waiting > 0];
    return () => isSaving || this.#waiting > 0 || this.#sent !== sent;
  }

  /**
   * Keep what GanttApp made, changed or wrote on a task; resolves to the task as kept, which GanttApp puts over its own.
   *
   * @remarks
   * A change GanttApp writes no line of the history for is not held before its answer: by its history it would pass for
   * the server's version, and pressed again after a refusal it would change nothing. A task moved to another project is
   * refused first: sent as an edit, it would lose what the other project has no place for, unsaid.
   *
   * @knownIssue scope - a task cannot be moved to another project (VH-784)
   */
  save(next: WindowTask, change: WindowTaskChange): Promise<WindowTask> {
    if (change.action === 'item.move') return Promise.reject(new ComingLaterError(NO_MOVE));
    if (change.action === 'item.create') return this.#inLine(this.#making, next, () => this.#make(next, change));
    const line = this.#lineOf(next.key);
    if (change.action === 'item.comment')
      return this.#inLine(line, next, () => this.#store.comment(next.key, commentAdding(next)));
    const shown = this.#versions.under(next);
    if (shown !== null && next.history.length > shown.history.length) this.#versions.hearMade(next);
    return this.#inLine(line, next, () => this.#change(shown, next, change));
  }

  /** Send a save once those before it in its line are over, and hear the task it leaves. */
  #inLine(line: Serial, next: WindowTask, send: () => Promise<WindowTask>): Promise<WindowTask> {
    this.#waiting += 1;
    return line.run(async () => {
      this.#sent = {};
      try {
        const kept = await send();
        this.#versions.hear({ ...next, ...kept });
        return kept;
      } catch (error: unknown) {
        if (error instanceof TaskChangedError) this.#versions.hear(error.task);
        throw error;
      } finally {
        this.#waiting -= 1;
      }
    });
  }

  #lineOf(key: string): Serial {
    const line = this.#saving.get(key) ?? new Serial();
    this.#saving.set(key, line);
    return line;
  }

  /** Make a task; one asked again after its answer was lost goes by the same id, so it is not made twice. */
  async #make(next: WindowTask, change: WindowTaskChange): Promise<WindowTask> {
    const asked = taskAdding(next, change);
    const said = canonical(asked);
    const id = this.#lost.get(said) ?? this.#store.newId();
    this.#lost.delete(said);
    try {
      return await this.#store.add({ ...asked, id });
    } catch (error: unknown) {
      if (error instanceof LostAnswerError) this.#lost.set(said, id);
      throw error;
    }
  }

  async #change(shown: WindowTask | null, next: WindowTask, change: WindowTaskChange): Promise<WindowTask> {
    if (shown === null) throw new ConflictError(GONE);
    try {
      const asked = taskChanging({ shown, kept: this.#keptOf(shown), next }, change);
      return asked === null ? shown : await this.#store.change(next.key, asked);
    } catch (error: unknown) {
      this.#refused.set(next, shown);
      throw error;
    }
  }

  /** The task as the server had it, when GanttApp showed it with a change that was refused meanwhile. */
  #keptOf(shown: WindowTask): WindowTask {
    const before = this.#refused.get(shown);
    return before === undefined ? shown : this.#keptOf(before);
  }
}
