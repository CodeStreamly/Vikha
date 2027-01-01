// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the tasks of a status, a type or a priority get once it goes: one answer for all of them, or an answer of its own
 * for each, given over exactly the tasks that have it now.
 *
 * @remarks
 * A person is shown the tasks before they answer, so the removal carries their keys, today's or former ones; an agent,
 * which does not carry thousands of them, the mark of what it read. One more or one fewer now, and nothing is removed.
 * With neither, every task gets the one answer, as nobody was shown them.
 */
import type { TaskAnswer, TasksShown } from '@vikha/domain';
import { ListChangedError } from './conflict.ts';
import type { OwnTask } from './ownTasks.ts';
import { RefusedError } from './recording.ts';

/** The mark of an agent's reading, which stands for the keys it was told. */
export interface Marked {
  readonly mark?: string;
}

/** What the tasks of an entry that goes get, and which of them whoever says it was shown. */
export interface Answering extends TasksShown, Marked {
  /** What every task gets that has no answer of its own; null when nobody said. */
  readonly to: string | null;
}

/** A task that has the entry, with what it gets. */
export interface AnsweredTask {
  readonly task: OwnTask;
  /** The key it was shown under. */
  readonly shown: string;
  readonly to: string;
  readonly state?: string;
}

/** Tasks whose project or type does not work with what they would get. */
export class AnswersLackingError extends RefusedError {
  /** What the page knows the refusal by. */
  readonly kind = 'lacks';
  /** The keys of all of them, as they were shown. */
  readonly keys: readonly string[];

  /** The refusal over the tasks with these keys. */
  constructor(keys: readonly string[]) {
    super(`What these tasks would get is not there for them: ${keys.join(', ')}`);
    this.keys = keys;
  }
}

/** Whether whoever answers was shown the tasks. */
export function isShown({ seen, mark }: Answering): boolean {
  return seen !== undefined || mark !== undefined;
}

/** What is said of the tasks beside the one answer for all, as a change of the lists carries it on. */
export function shownOf({ each, seen, mark }: Answering): Omit<Answering, 'to'> {
  return {
    ...(each === undefined ? {} : { each }),
    ...(seen === undefined ? {} : { seen }),
    ...(mark === undefined ? {} : { mark }),
  };
}

/** How the history of the lists says where the tasks went that had an answer of their own; nothing for none. */
export function apartSaid({ each = {} }: TasksShown): string {
  const n = Object.keys(each).length;
  return n === 0 ? '' : `, but for ${String(n)} with an answer of their own`;
}

/** The numbers of the hash the mark is made with (FNV-1a, 64 bits). */
const [OFFSET, PRIME] = [0xcbf29ce484222325n, 0x100000001b3n];

/** The mark of a reading of these tasks: another one as soon as one more or one fewer is among them. */
export function tasksMark(tasks: readonly Pick<OwnTask, 'key'>[]): string {
  const keys = tasks.map(({ key }) => key).toSorted();
  const codes = Array.from(keys.join(' '), (letter) => BigInt(letter.charCodeAt(0)));
  const hash = codes.reduce((sum, code) => BigInt.asUintN(64, (sum ^ code) * PRIME), OFFSET);
  return `${String(keys.length)}-${hash.toString(16)}`;
}

/** Each task by every key it has or had; one that has a key now is found by it before one that had it. */
function byKeys(tasks: readonly OwnTask[]): ReadonlyMap<string, OwnTask> {
  const former = tasks.flatMap((task) => task.formerKeys.map((key) => [key, task] as const));
  return new Map([...former, ...tasks.map((task) => [task.key, task] as const)]);
}

/**
 * The key each task was shown under; none where only the mark of a reading, or nothing, is said.
 *
 * @throws ListChangedError when the tasks shown are not exactly these.
 */
function shownUnder(having: readonly OwnTask[], { seen, mark }: Answering): ReadonlyMap<OwnTask, string> {
  const found = byKeys(having);
  const shown = new Map(
    seen?.flatMap((key) => {
      const task = found.get(key);
      return task === undefined ? [] : [[task, key] as const];
    }),
  );
  const isMarked = mark === undefined || mark === tasksMark(having);
  const isSame = seen === undefined ? isMarked : [seen.length, shown.size].every((many) => many === having.length);
  if (!isSame) throw new ListChangedError('The tasks that have it');
  return shown;
}

/** The answers of their own by the task they are for. */
function ownAnswers(having: readonly OwnTask[], { each = {} }: Answering): ReadonlyMap<OwnTask, TaskAnswer> {
  const found = byKeys(having);
  return new Map(
    Object.entries(each).map(([key, answer]) => {
      const task = found.get(key);
      if (task === undefined)
        throw new RefusedError(`${key} does not have it: say an answer only for the tasks that do`);
      return [task, answer];
    }),
  );
}

/**
 * Each task that has the entry, with what it gets: its own answer, else the one for all.
 *
 * @throws ListChangedError when they are not the tasks that were shown; RefusedError for an answer to one that has it
 *   not; `waiting` of how many get nothing, since nobody said what.
 */
export function tasksAnswered(
  having: readonly OwnTask[],
  asked: Answering,
  waiting: (left: number) => Error,
): AnsweredTask[] {
  const [shown, own] = [shownUnder(having, asked), ownAnswers(having, asked)];
  const all = asked.to === null ? null : { to: asked.to };
  const answered = having.flatMap((task) => {
    const answer = own.get(task) ?? all;
    return answer === null ? [] : [{ task, shown: shown.get(task) ?? task.key, ...answer }];
  });
  if (answered.length < having.length) throw waiting(having.length - answered.length);
  return answered;
}

/**
 * Refuses answers there is no place for where their tasks are, all of them at once.
 *
 * @throws AnswersLackingError with their keys.
 */
export function refuseLacking(answered: readonly AnsweredTask[], isThere: (one: AnsweredTask) => boolean): void {
  const lacking = answered.filter((one) => !isThere(one));
  if (lacking.length > 0) throw new AnswersLackingError(lacking.map(({ shown }) => shown));
}
