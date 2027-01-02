// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a refused save says beside its sentence: the field at fault, and the kind the page has words of its own for. */
import { NotConnectedError } from '../application/ports.ts';
import { AnswersLackingError } from '../domain/answeredTasks.ts';
import { WorkRefusedError } from '../domain/changingWork.ts';
import { EntryChangedError } from '../domain/conflict.ts';
import { LinkRefusedError } from '../domain/linkRefusals.ts';
import { NameTakenError } from '../domain/namingRefusals.ts';
import { TrackerProjectTakenError } from '../domain/pickedProjects.ts';
import { PriorityStuckError } from '../domain/priorityRefusals.ts';
import { FieldRefusedError } from '../domain/recording.ts';
import { RoleBeyondError, RoleChangedError, RolePeopleLeftError } from '../domain/roleRefusals.ts';
import { TaskChangedError, TasksLeftError } from '../domain/taskRefusals.ts';

/**
 * The kind of a refusal and what it is of: the type a status is needed by, or the name and the project that holds it,
 * where the person sees that one; none for one whose kind says all there is to say.
 */
function kindOf(error: Error): Record<string, unknown> {
  if (error instanceof WorkRefusedError) return { kind: error.kind, type: error.type };
  if (error instanceof TaskChangedError) return { kind: error.kind, task: error.task };
  if (error instanceof TasksLeftError) return { kind: error.kind, tasks: error.tasks };
  if (!(error instanceof NameTakenError)) return {};
  const { said: name, holder } = error;
  const held = holder === null ? {} : { holder: { name: holder.name, former: holder.isFormer } };
  return { kind: error.kind, name, ...held };
}

/** The kind of a role's refusal, and what it is over; none where it is over nothing, and for any other. */
function roleKindOf(error: Error): Record<string, unknown> {
  if (error instanceof RolePeopleLeftError) return { kind: error.kind, people: error.people };
  if (error instanceof RoleChangedError) return { kind: error.kind, now: error.now };
  return error instanceof RoleBeyondError ? { kind: error.kind, of: error.of } : {};
}

/** The kind of a refusal over the priorities or an entry of the lists, and what it is over; none where it is over nothing. */
function listKindOf(error: Error): Record<string, unknown> {
  if (error instanceof EntryChangedError) return { conflict: true, now: error.now };
  if (error instanceof PriorityStuckError)
    return { kind: error.kind, ...(error.tasks === null ? {} : { n: error.tasks }) };
  return error instanceof AnswersLackingError ? { kind: error.kind, keys: error.keys } : {};
}

/** The kind of a tracker's project taken, and the name of the project that has it, where the person sees that one. */
function takenOf({ kind, holder }: TrackerProjectTakenError): Record<string, unknown> {
  return { kind, ...(holder === null ? {} : { holder }) };
}

/** The fields an answer to this refusal has beside `error`; none for one that only says why. */
export function refusedWith(error: Error): Record<string, unknown> {
  if (error instanceof NotConnectedError) return { reason: 'not-connected' };
  if (error instanceof TrackerProjectTakenError) return takenOf(error);
  return {
    ...(error instanceof FieldRefusedError ? { field: error.field } : {}),
    ...('kind' in error ? { kind: error.kind } : {}),
    ...kindOf(error),
    ...roleKindOf(error),
    ...listKindOf(error),
    ...(error instanceof LinkRefusedError ? error.told : {}),
  };
}
