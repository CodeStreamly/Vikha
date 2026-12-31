// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The folder a tracker's tasks are read from, brought level with the copy of them that lasts (#235), and that copy
 * given what a pull left in the folder.
 *
 * @remarks
 * The folder's state names the pull it stands at (`kept`), written in one file with what tells the tasks. A pull writes
 * the state anew without it, and so does a release from before the copy, so a folder whose state names none is taken
 * whole from the copy, and a pull cut off half way costs nothing but itself.
 *
 * Whether the folder is behind is asked on a read, by one small query and no more than once in five seconds, or at
 * once after another server told of a change; never by a timer.
 */
import type { NotKept, PullKept, PullMade, TaskCopies } from '../../application/taskCopyPorts.ts';
import type { TrackerRead } from '../../domain/trackerRead.ts';
import type { FolderLine } from '../folderLine.ts';
import type { JiraCache } from './cache.ts';
import { doneIn, itemsText, itemsTold, saidBy, stateOf, type CacheState } from './cacheState.ts';
import { Joining, type MadeOver } from './joining.ts';

/** The folder, the turns over it, the copy that lasts, and what the workspace's settings said its tracker is read for. */
export interface LevelPlaces {
  readonly folder: JiraCache;
  readonly copies: TaskCopies;
  readonly line: FolderLine;
  readonly readFor: TrackerRead;
}

/** The folder over the copy that lasts. */
export class LastingFolder {
  readonly #folder: JiraCache;
  readonly #copies: TaskCopies;
  readonly #line: FolderLine;
  readonly #readFor: TrackerRead;

  /** This folder over this copy. */
  constructor({ folder, copies, line, readFor }: LevelPlaces) {
    this.#folder = folder;
    this.#copies = copies;
    this.#line = line;
    this.#readFor = readFor;
  }

  /** The folder brought to the last pull kept, unless that is sure or a pull writes the folder. */
  async level(): Promise<void> {
    const { word, isPulling } = this.#line;
    if (isPulling || word.isGood()) return;
    const asked = word.asking();
    const last = await this.#copies.last();
    const here = this.#folder.state().kept ?? 0;
    if (last === null || last.pull === 0) await this.#putIn(last);
    else if (here > last.pull) await this.#take(0);
    else if (here < last.pull) await this.#take(here);
    else this.#tell(last);
    word.give(asked);
  }

  /** What a pull made now is made over: the pull the folder stands at, and what the settings say. */
  made(): PullMade {
    return { before: this.#folder.state().kept ?? 0, readFor: this.#readFor };
  }

  /** The folder in this state stands at this pull: both are written at once. */
  stand(state: CacheState, pull: number): void {
    this.#folder.writeState({ ...state, kept: pull });
    this.#line.stands = pull;
  }

  /**
   * Keep the folder as it is as the pull after this one, with these tasks brought, all of them where none was kept; the
   * folder stands at it once kept.
   */
  async keep({ pull, brought }: Pick<MadeOver, 'pull' | 'brought'>): Promise<'kept' | NotKept> {
    const [state, keys] = [this.#folder.state(), this.#folder.keys()];
    const kept = await this.#copies.keep({
      ...{ before: pull, readFor: this.#readFor, ...doneIn(state) },
      ...{ keys, state: itemsText(state) },
      ...{ brought: pull === 0 ? keys : brought, bodyOf: (key) => this.#folder.textOf(key) },
    });
    if (typeof kept === 'string') return kept;
    this.stand(state, kept);
    return 'kept';
  }

  /** The pull in the folder joined with what was kept since the one it was made over; null when it adds nothing. */
  async join(over: MadeOver): Promise<MadeOver | null> {
    const next = await this.#copies.after(over.pull, (found) => new Joining(this.#folder, over, found));
    if (next === null) this.#line.stands = this.made().before;
    return next;
  }

  /** Nothing in the folder is of any use: the next read takes it whole from the copy. */
  leave(): void {
    this.#folder.clear();
    this.#line.word.doubt();
  }

  /** How the last pull went, written into the folder where it says otherwise. */
  #tell(last: PullKept): void {
    const state = this.#folder.state();
    const told = { ...state, ...saidBy(last) };
    if (JSON.stringify(told) !== JSON.stringify(state)) this.#folder.writeState(told);
    this.#line.stands = last.pull;
  }

  /** What the pulls after this one left taken into the folder; after 0, everything. */
  #take(after: number): Promise<void> {
    const folder = this.#folder;
    return this.#copies.after(after, (found) => {
      const left = new Set(found.keys);
      for (const key of folder.keys()) if (!left.has(key)) folder.drop(key);
      return {
        take: (tasks) => {
          for (const { body } of tasks) folder.saveText(body);
        },
        done: () => {
          this.stand(stateOf(found), found.pull);
        },
      };
    });
  }

  /** The tasks a folder has from before there was a copy put in as the first pull; else how the pulls went, if any did. */
  async #putIn(last: PullKept | null): Promise<void> {
    if (itemsTold(this.#folder.state()) === null) {
      if (last !== null) this.#tell(last);
      return;
    }
    const kept = await this.keep({ pull: 0, brought: this.#folder.keys() });
    if (kept === 'behind') await this.#take(0);
  }
}
