// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a refused save says beside its sentence: the field at fault, and the kind the page has words of its own for. */
import { NotConnectedError } from '../application/ports.ts';
import { AnswersLackingError } from '../domain/answeredTasks.ts';
import { WorkRefusedError } from '../domain/changingWork.ts';
import { EntryChangedError, ListChangedError } from '../domain/conflict.ts';
import { KeyShapeError, NameTakenError, StepGoneError } from '../domain/namingRefusals.ts';
import { TrackerProjectTakenError } from '../domain/pickedProjects.ts';
import { PriorityRefusedError, PriorityStuckError } from '../domain/priorityRefusals.ts';
import { FieldRefusedError } from '../domain/recording.ts';
import { RoleBeyondError, RoleChangedError, RolePeopleLeftError, RoleRefusedError } from '../domain/roleRefusals.ts';
import { TaskChangedError, TaskRefusedError, TasksLeftError } from '../domain/taskRefusals.ts';
import { ElsewhereError } from '../domain/wholeWorkspace.ts';

/** The refusals whose kind says all there is to say. */
const KIND_ALONE = [StepGoneError, KeyShapeError, TaskRefusedError] as const;

/**
 * The kind of a refusal and what it is of: the type a status is needed by, or the name and the project that holds it,
 * where the person sees that one.
 */
function kindOf(error: Error): Record<string, unknown> {
  if (error instanceof WorkRefusedError) return { kind: error.kind, type: error.type };
  if (error instanceof TaskChangedError) return { kind: error.kind, task: error.task };
  if (error instanceof TasksLeftError) return { kind: error.kind, tasks: error.tasks };
  const alone = KIND_ALONE.map((one) => (error instanceof one ? error.kind : null)).find((kind) => kind !== null);
  if (alone !== undefined) return { kind: alone };
  if (!(error instanceof NameTakenError)) return {};
  const { said: name, holder } = error;
  const held = holder === null ? {} : { holder: { name: holder.name, former: holder.isFormer } };
  return { kind: error.kind, name, ...held };
}

/** The kind of a role's refusal, and what it is over; none for any other. */
function roleKindOf(error: Error): Record<string, unknown> {
  if (error instanceof RoleRefusedError) return { kind: error.kind };
  if (error instanceof RolePeopleLeftError) return { kind: error.kind, people: error.people };
  if (error instanceof RoleChangedError) return { kind: error.kind, now: error.now };
  return error instanceof RoleBeyondError ? { kind: error.kind, of: error.of } : {};
}

/** The kind of a refusal over the priorities or an entry of the lists, and what it is over; none for any other. */
function listKindOf(error: Error): Record<string, unknown> {
  if (error instanceof EntryChangedError) return { conflict: true, now: error.now };
  if (error instanceof PriorityStuckError)
    return { kind: error.kind, ...(error.tasks === null ? {} : { n: error.tasks }) };
  if (error instanceof AnswersLackingError) return { kind: error.kind, keys: error.keys };
  const alone = [PriorityRefusedError, ListChangedError, ElsewhereError].find((one) => error instanceof one);
  return alone !== undefined && 'kind' in error ? { kind: error.kind } : {};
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
    ...kindOf(error),
    ...roleKindOf(error),
    ...listKindOf(error),
  };
}
