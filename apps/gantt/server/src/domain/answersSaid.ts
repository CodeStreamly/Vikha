// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What single tasks get when their status, type or priority goes, said in words, as an agent says it: each task by its
 * key, over the reading its mark stands for.
 */
import type { TaskAnswer } from '@vikha/domain';
import type { Answering } from './answeredTasks.ts';
import { RefusedError } from './recording.ts';

/** What one task gets in place of what it has; every entry is named by its id or its name. */
interface AnswerSaid {
  readonly task: string;
  readonly to: string;
  /** The status it gets with another type, where that type has not its own. */
  readonly status?: string | undefined;
}

/** The tasks with an answer of their own, and the mark of the reading that showed them. */
export interface AnswersSaid {
  readonly each?: readonly AnswerSaid[] | undefined;
  readonly mark?: string | undefined;
}

/** What a refusal of answers with no reading behind them says to do. */
const UNREAD =
  'An answer for single tasks goes with the mark of the reading that showed them: read the tasks that have it first, then say both';

/**
 * The answers as the rules read them, `meantBy` telling what the words of one mean.
 *
 * @throws RefusedError for answers without a mark, two for one task, and what `meantBy` throws.
 */
export function answersSaid(
  { each = [], mark }: AnswersSaid,
  meantBy: (said: AnswerSaid) => TaskAnswer,
): Pick<Answering, 'each' | 'mark'> {
  if (mark === undefined && each.length > 0) throw new RefusedError(UNREAD);
  const twice = each.find(({ task }, at) => each.findIndex((one) => one.task === task) !== at);
  if (twice !== undefined) throw new RefusedError(`${twice.task} has two answers: say one`);
  if (mark === undefined) return {};
  return { mark, each: Object.fromEntries(each.map((one) => [one.task, meantBy(one)])) };
}
