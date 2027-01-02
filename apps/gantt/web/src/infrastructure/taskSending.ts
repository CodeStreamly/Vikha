// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sending a save of a task kept in Vikha, or of a link between two of them, to the local server: the answer when it is
 * whole, a refusal as what it is, and an answer lost when it is not known whether the save was kept.
 */
import { ConflictError, ServerFailureError } from '../application/ports.ts';
import { LostAnswerError, TaskChangedError, TaskRefusedError } from '../application/taskRefusals.ts';
import { bodyOf, failureOf, fieldOf, jsonRequest, textOf, type Fetch, type Reply } from './serverAnswer.ts';
import { isTask, linkRefusalOf } from './taskAnswer.ts';

/** How long the server has to answer, so that a request with no answer does not hold the task's later saves. */
const LIMIT_MS = 30_000;

/** The first status that says the server failed: whether it kept the task first is not known. */
const FAILED = 500;

/** The kind of the one failure that is a refusal: with the database away nothing was kept. */
const AWAY = 'database-away';

/** What a save with no answer is said with. */
const NO_ANSWER = 'no answer from the server, so it is not known whether it was kept';

/** A failure of the server as an answer lost, with the code of its request when it has one; a refusal as it is. */
function failedWith(failure: Error): Error {
  if (!(failure instanceof ServerFailureError)) return new LostAnswerError(failure.message, { cause: failure });
  if (failure.kind === AWAY) return failure;
  return new LostAnswerError(failure.message, { cause: failure, code: failure.code });
}

/**
 * Why the save was not kept: a link refused, a field of the task when the body names one, or the task changed meanwhile,
 * with the task as it is when the body has it.
 */
function refusalOf(status: number, body: unknown): Error {
  const [failure, field, kind] = [failureOf(status, body), textOf(body, 'field'), textOf(body, 'kind')];
  if (status >= FAILED) return failedWith(failure);
  const link = linkRefusalOf(body, failure.message);
  if (link !== null) return link;
  if (field !== null && kind !== null) return new TaskRefusedError(field, kind, failure.message);
  const task = fieldOf(body, 'task');
  return failure instanceof ConflictError && isTask(task) ? new TaskChangedError(failure.message, task) : failure;
}

/** Posts a save to this path and reads its answer with `read`, which says null of one that is not whole. */
type SaveSender = <T extends object>(path: string, asked: object, read: (body: unknown) => T | null) => Promise<T>;

/** What sends the saves over this fetch. */
export function saveSender(fetchFn: Fetch<'POST'>): SaveSender {
  const sent = (path: string, asked: object): Promise<Reply> =>
    fetchFn(path, { ...jsonRequest('POST', asked), signal: AbortSignal.timeout(LIMIT_MS) }).catch((cause: unknown) => {
      throw new LostAnswerError(NO_ANSWER, { cause });
    });
  return async (path, asked, read) => {
    const reply = await sent(path, asked);
    const body = await bodyOf(reply);
    if (!reply.ok) throw refusalOf(reply.status, body);
    const saved = read(body);
    if (saved === null) throw new LostAnswerError(NO_ANSWER, { cause: fieldOf(body, 'unreadable') });
    return saved;
  };
}
