// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Each task the page shows, as it was heard since the page opened, so that a save is compared with the version it was
 * made over.
 *
 * @remarks
 * GanttApp keeps an open form on the plan the form was opened on, whatever is heard meanwhile: compared with the newest
 * version, a change somebody else made under the form would look like the person's own wish to undo it. A task's history
 * only grows, and GanttApp adds its lines after those the task had, so a save tells its version by them.
 */
import { canonical } from '@vikha/domain';
import type { WindowTask } from './ownTaskChange.ts';

/**
 * How many versions of one task are kept.
 *
 * @remarks
 * The page is not told when a form opens, so none is known to be done with: past this many the one heard first is let
 * go, and a task that a plan no longer has is let go whole. A save made over a version let go is refused as changed.
 */
const MOST = 20;

/** Whether nothing was changed between the two versions. */
function isSame(one: WindowTask, other: WindowTask): boolean {
  return canonical(one.history) === canonical(other.history);
}

/** The versions of every task on the page. */
export class TaskVersions {
  /** By the task's key, in the order they were heard. */
  #heard = new Map<string, readonly WindowTask[]>();
  /** Those GanttApp made and the server has not said: another save may be made over one before its answer. */
  readonly #made = new WeakSet<WindowTask>();

  /** Hear the tasks of a plan, which are all there are. */
  hearAll(tasks: readonly WindowTask[]): void {
    this.#heard = new Map(tasks.map((task) => [task.key, this.#with(task)]));
  }

  /** Hear a task as the server has it. */
  hear(task: WindowTask): void {
    this.#heard.set(task.key, this.#with(task));
  }

  /** Hear a task as GanttApp made it, shown before the server has kept it. */
  hearMade(task: WindowTask): void {
    this.#made.add(task);
    this.#heard.set(task.key, this.#with(task));
  }

  #with(task: WindowTask): readonly WindowTask[] {
    const heard = this.#heard.get(task.key) ?? [];
    const last = heard.at(-1);
    const isAgain = last !== undefined && isSame(last, task);
    return [...(isAgain ? heard.slice(0, -1) : heard), task].slice(-MOST);
  }

  /** The version this task was made over: the one with the longest history that its own begins with; null for none. */
  under(next: WindowTask): WindowTask | null {
    const heard = this.#heard.get(next.key) ?? [];
    return heard.reduce<WindowTask | null>((found, one) => {
      const isLonger = found === null || one.history.length >= found.history.length;
      return isLonger && this.#isUnder(one, next) ? one : found;
    }, null);
  }

  /**
   * Whether the task goes on from this version.
   *
   * @remarks
   * A line GanttApp wrote counts only as the very same object: pressed again after a refusal the form writes it anew
   * over the version before, and to take the refused one for its version would lose the change.
   */
  #isUnder(version: WindowTask, next: WindowTask): boolean {
    const isMade = this.#made.has(version);
    return version.history.every((line, at) => {
      const own = next.history[at];
      return line === own || (!isMade && canonical(line) === canonical(own ?? null));
    });
  }
}
