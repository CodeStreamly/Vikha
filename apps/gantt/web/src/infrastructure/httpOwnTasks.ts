// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha at the local server (`apps/gantt/server/src/interface/taskBodies.ts` says what it takes) as
 * the page's OwnTasksStore.
 */
import type { WindowTask } from '../application/ownTaskChange.ts';
import { LostAnswerError, TaskChangedError, TaskRefusedError, type OwnTasksStore } from '../application/ownTasks.ts';
import { ConflictError, ServerFailureError } from '../application/ports.ts';
import { bodyOf, failureOf, fieldOf, jsonRequest, textOf, type Fetch, type Reply } from './serverAnswer.ts';

/** What every task says in text, and what it lists. */
const [TEXTS, LISTS] = [
  ['key', 'title', 'type', 'status', 'cat', 'kind', 'state'],
  ['blocks', 'history'],
] as const;

/** Whether a value is a task whole enough to be drawn and changed again. */
function isTask(value: unknown): value is WindowTask {
  return TEXTS.every((key) => textOf(value, key) !== null) && LISTS.every((key) => Array.isArray(fieldOf(value, key)));
}

/** How long the server has to answer, so that a request with no answer does not hold the task's later saves. */
const LIMIT_MS = 30_000;

/** The first status that says the server failed: whether it kept the task first is not known. */
const FAILED = 500;

/** The kind of the one failure that is a refusal: with the database away nothing was kept (#769). */
const AWAY = 'database-away';

/** What a save with no answer is said with. */
const NO_ANSWER = 'no answer from the server, so it is not known whether it was kept';

/** A failure of the server as an answer lost, with the code of its request when it has one; a refusal as it is. */
function failedWith(failure: Error): Error {
  if (!(failure instanceof ServerFailureError)) return new LostAnswerError(failure.message, { cause: failure });
  if (failure.kind === AWAY) return failure;
  return new LostAnswerError(failure.message, { cause: failure, code: failure.code });
}

/** Why the task was not kept: at a field when the body names one, with the task as it is when the body has it. */
function refusalOf(status: number, body: unknown): Error {
  const [failure, field, kind] = [failureOf(status, body), textOf(body, 'field'), textOf(body, 'kind')];
  if (status >= FAILED) return failedWith(failure);
  if (field !== null && kind !== null) return new TaskRefusedError(field, kind, failure.message);
  const task = fieldOf(body, 'task');
  return failure instanceof ConflictError && isTask(task) ? new TaskChangedError(failure.message, task) : failure;
}

/** The tasks over HTTP: each request answered with the task as kept, each making given an id by `newId`. */
export function httpOwnTasks(fetchFn: Fetch<'POST'>, newId: () => string): OwnTasksStore {
  const sent = (path: string, asked: object): Promise<Reply> =>
    fetchFn(`/api/tasks${path}`, { ...jsonRequest('POST', asked), signal: AbortSignal.timeout(LIMIT_MS) }).catch(
      (cause: unknown) => {
        throw new LostAnswerError(NO_ANSWER, { cause });
      },
    );
  const kept = async (path: string, asked: object): Promise<WindowTask> => {
    const reply = await sent(path, asked);
    const body = await bodyOf(reply);
    if (!reply.ok) throw refusalOf(reply.status, body);
    const task = fieldOf(body, 'task');
    if (!isTask(task)) throw new LostAnswerError(NO_ANSWER, { cause: fieldOf(body, 'unreadable') });
    return task;
  };
  return {
    newId,
    add: (asked) => kept('', asked),
    change: (key, asked) => kept(`/${encodeURIComponent(key)}`, asked),
    comment: (key, asked) => kept(`/${encodeURIComponent(key)}/comments`, asked),
  };
}
