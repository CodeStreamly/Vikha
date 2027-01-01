// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the workspace's statuses, types and priorities out of the server's answers, and why it refused a change of
 * them or of the priorities a project works with (`apps/gantt/server/src/interface/refusedWith.ts`).
 */
import {
  PRIORITY_COLORS,
  WORK_LEVELS,
  WORK_MEANINGS,
  type WorkPriority,
  type WorkStatus,
  type WorkType,
} from '@vikha/domain';
import { ConflictError } from '../application/ports.ts';
import type { KeptLists } from '../application/work.ts';
import { EntryChangedError, WorkRefusedError, type WorkRefusal } from '../application/workRefusals.ts';
import { everyOf, failureOf, fieldOf, isTextOrNull, oneOf, textOf } from './serverAnswer.ts';

/** What an entry of any list says: its id, its name, and which of the words of its list it has. */
type Listed<Word> = readonly [named: Pick<WorkStatus, 'id' | 'name'>, word: Word];

/** The id and the name of an entry, with the one of these words it has under this key; null when the value lacks one. */
function listedOf<Word extends string>(value: unknown, key: string, words: readonly Word[]): Listed<Word> | null {
  const [id, name, word] = [textOf(value, 'id'), fieldOf(value, 'name'), oneOf(words, fieldOf(value, key))];
  return id !== null && word !== null && isTextOrNull(name) ? [{ id, name }, word] : null;
}

/** A value that is text; null for any other. */
const wordOf = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** The status a value is; null when it is none. */
function statusOf(value: unknown): WorkStatus | null {
  const listed = listedOf(value, 'means', WORK_MEANINGS);
  return listed && { ...listed[0], means: listed[1] };
}

/** The type a value is, null for every status; null when it is none. */
function typeOf(value: unknown): WorkType | null {
  const listed = listedOf(value, 'level', WORK_LEVELS);
  const through = fieldOf(value, 'statuses');
  const statuses = everyOf(through, wordOf);
  if (statuses === null && through !== null) return null;
  return listed && { ...listed[0], level: listed[1], statuses };
}

/** The priority a value is; null when it is none. */
function priorityOf(value: unknown): WorkPriority | null {
  const [listed, note] = [listedOf(value, 'color', PRIORITY_COLORS), fieldOf(value, 'note')];
  return listed && isTextOrNull(note) ? { ...listed[0], color: listed[1], note } : null;
}

/** The lists a body holds; null when it does not hold every one whole. */
export function listsIn(body: unknown): KeptLists | null {
  const work = fieldOf(body, 'work');
  const [statuses, types] = [everyOf(fieldOf(work, 'statuses'), statusOf), everyOf(fieldOf(work, 'types'), typeOf)];
  const [priorities, priority] = [everyOf(fieldOf(work, 'priorities'), priorityOf), textOf(work, 'priority')];
  if (statuses === null || types === null) return null;
  return priorities === null || priority === null ? null : { statuses, types, priorities, priority };
}

/** Why a change over an entry that is another now was not made: with the entry as it is, where the body tells it. */
function changedMeanwhile(failure: Error, now: unknown): Error {
  if (now === null) return new EntryChangedError(failure.message, null);
  const entry = typeOf(now) ?? statusOf(now) ?? priorityOf(now);
  return entry === null ? failure : new EntryChangedError(failure.message, entry);
}

/**
 * What a removal is refused with for tasks the page was not told of; null for any other refusal.
 *
 * @remarks
 * The settings ask where the tasks go only when the plan on the page has some, so this comes when the tasks are newer.
 */
function tasksLeft(body: unknown): string | null {
  const tasks = fieldOf(body, 'tasks');
  if (typeof tasks !== 'number') return null;
  return tasks === 1
    ? '1 task has it now, choose where it goes'
    : `${String(tasks)} tasks have it now, choose where they go`;
}

/** What a refusal says beside its sentence; a part the body does not say, or says in no such shape, is left out. */
function partsOf(body: unknown): Partial<WorkRefusal> {
  const [field, kind, type] = [textOf(body, 'field'), textOf(body, 'kind'), textOf(body, 'type')];
  const [n, keys] = [fieldOf(body, 'n'), everyOf(fieldOf(body, 'keys'), wordOf)];
  return {
    ...(field !== null && { field }),
    ...(kind !== null && { kind }),
    ...(type !== null && { type }),
    ...(typeof n === 'number' && { n }),
    ...(keys !== null && { keys }),
  };
}

/**
 * The refusal with all the body says of it; the failure itself when the body names neither a field nor a kind.
 *
 * @remarks
 * Tasks newer than the page are told as `changed`, as any other tasks than the person was shown: the form reads them
 * again and keeps what was answered.
 */
function refusedWith(failure: Error, body: unknown): Error {
  const said = partsOf(body);
  if (said.field === undefined && said.kind === undefined) return failure;
  if (said.kind !== 'tasks') return new WorkRefusedError(failure.message, said);
  return new WorkRefusedError(tasksLeft(body) ?? failure.message, { ...said, kind: 'changed' });
}

/**
 * Why a change of the lists, or of a project's priorities, was not made: the entry it was over is another now, or a
 * refusal with all the body says of it, else what every other answer says.
 */
export function workRefusalOf(status: number, body: unknown): Error {
  const failure = failureOf(status, body);
  const isOver = failure instanceof ConflictError && fieldOf(body, 'conflict') === true;
  return isOver ? changedMeanwhile(failure, fieldOf(body, 'now')) : refusedWith(failure, body);
}
