// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of a tracker whose folder does not last (#235): every pull is kept in the database too, and a machine whose
 * folder is behind is given what it lacks before the tasks are read (`lastingFolder.ts`).
 *
 * @remarks
 * The plan is still drawn from the folder: read whole from the database each time, a large company's tasks would be sent
 * again at every save. Two servers may pull at once: the one kept second is joined with the first and kept again.
 */
import { SharedStep } from '@vikha/domain';
import { ReadOtherwiseError } from '../../application/ports.ts';
import type { ErrorReporter, PullState, TaskSource } from '../../application/ports.ts';
import type { PullMade } from '../../application/taskCopyPorts.ts';
import type { SourcedTask } from '../../domain/tasks.ts';
import type { FolderLine } from '../folderLine.ts';
import type { JiraCache } from './cache.ts';
import { doneIn, itemsTold } from './cacheState.ts';
import type { MadeOver } from './joining.ts';
import { LastingFolder, type LevelPlaces } from './lastingFolder.ts';

/** How many times a pull is kept again after another came first, before it is left to the next one. */
const TRIES = 3;

/** What makes a workspace's tasks last: the copy of them, the turns over its folder, what is read, where a failure is told. */
export interface Lasting extends Omit<LevelPlaces, 'folder'> {
  readonly reporter: ErrorReporter;
}

/** A tracker's tasks, the same on every machine that serves the workspace. */
export class LastingTasks implements TaskSource {
  readonly #source: TaskSource;
  readonly #folder: JiraCache;
  readonly #lasting: LastingFolder;
  readonly #line: FolderLine;
  readonly #copies: Lasting['copies'];
  readonly #reporter: ErrorReporter;
  readonly #levelled: SharedStep<void>;

  /** The tasks of this source, which reads and writes this folder. */
  constructor(source: TaskSource, places: Lasting & Pick<LevelPlaces, 'folder'>) {
    this.#source = source;
    this.#folder = places.folder;
    this.#lasting = new LastingFolder(places);
    this.#line = places.line;
    this.#copies = places.copies;
    this.#reporter = places.reporter;
    this.#levelled = new SharedStep(places.line.levels, () => this.#lasting.level());
  }

  /**
   * Pull into the folder what changed since the last pull on any machine, and keep it; why it failed is kept too.
   *
   * @throws ReadOtherwiseError when the workspace reads its tracker for something else by now: nothing of it is kept.
   */
  pull(): Promise<void> {
    const line = this.#line;
    return line.pulls.run(async () => {
      await line.levels.run(async () => {
        line.word.doubt();
        await this.#lasting.level();
        line.isPulling = true;
      });
      try {
        await this.#pulled();
      } finally {
        line.isPulling = false;
      }
    });
  }

  /** Every task as last pulled on any machine. */
  async tasks(): Promise<SourcedTask[]> {
    await this.#levelled.ask();
    return this.#source.tasks();
  }

  /** When the tasks were last pulled on any machine. */
  async pulledAt(): Promise<string> {
    await this.#levelled.ask();
    return this.#source.pulledAt();
  }

  /** How the pulls go, on whichever machine the last was. */
  async pullState(): Promise<PullState | null> {
    await this.#levelled.ask();
    return this.#source.pullState();
  }

  /** The number of the last pull of any machine that changed the tasks. */
  async standing(): Promise<number> {
    await this.#levelled.ask();
    return this.#line.stands;
  }

  /** Another server told of a change: the next read asks whether it was a pull. */
  doubt(): void {
    this.#line.word.takeBack();
  }

  /** The source's own pull, then what it left kept: a new pull where it changed the tasks, else only how it went. */
  async #pulled(): Promise<void> {
    const [base, made] = [this.#folder.state(), this.#lasting.made()];
    this.#folder.takeSaved();
    try {
      await this.#source.pull();
    } catch (error: unknown) {
      await this.#failed(made);
      throw error;
    }
    const state = this.#folder.state();
    if (itemsTold(state) !== itemsTold(base)) {
      await this.#keep({ pull: made.before, state: base, brought: this.#folder.takeSaved() });
    } else if (state.kept !== base.kept) {
      this.#lasting.stand(state, made.before);
      await this.#copies.tell({ ...made, went: doneIn(state) });
    }
  }

  /** Why the pull failed kept beside the tasks as they are; that it could not be is told, and hides nothing of the pull. */
  async #failed(made: PullMade): Promise<void> {
    const { failure } = this.#folder.state();
    if (failure === undefined) return;
    try {
      await this.#copies.tell({ ...made, went: { failure } });
    } catch (error: unknown) {
      this.#reporter.report(error, { action: 'keep why the tasks were not pulled' });
    }
  }

  /** Keep what the pull left, joined with what others kept meanwhile; left to the next pull when they keep coming first. */
  async #keep(own: MadeOver): Promise<void> {
    let over: MadeOver | null = own;
    for (let tries = 0; over !== null && tries < TRIES; tries += 1) {
      const kept = await this.#lasting.keep(over);
      if (kept === 'kept') return;
      if (kept === 'elsewhere') {
        this.#lasting.leave();
        throw new ReadOtherwiseError();
      }
      over = await this.#lasting.join(over);
    }
    if (over === null) return;
    const said = `A pull was not kept: others came first ${String(TRIES)} times`;
    this.#reporter.report(new Error(said), { action: 'keep the tasks pulled' });
  }
}
