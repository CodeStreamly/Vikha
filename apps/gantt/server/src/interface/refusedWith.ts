// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a refused save says beside its sentence: the field at fault, and the kind the page has words of its own for. */
import { WorkRefusedError } from '../domain/changingWork.ts';
import { NameTakenError, StepGoneError } from '../domain/namingRefusals.ts';
import { FieldRefusedError } from '../domain/recording.ts';
import { TaskChangedError, TaskRefusedError, TasksLeftError } from '../domain/taskRefusals.ts';

/**
 * The kind of a refusal and what it is of: the type a status is needed by, or the name and the project that holds it,
 * where the person sees that one.
 */
function kindOf(error: Error): Record<string, unknown> {
  if (error instanceof WorkRefusedError) return { kind: error.kind, type: error.type };
  if (error instanceof TaskChangedError) return { kind: error.kind, task: error.task };
  if (error instanceof TasksLeftError) return { kind: error.kind, tasks: error.tasks };
  if (error instanceof StepGoneError || error instanceof TaskRefusedError) return { kind: error.kind };
  if (!(error instanceof NameTakenError)) return {};
  const { said: name, holder } = error;
  const held = holder === null ? {} : { holder: { name: holder.name, former: holder.isFormer } };
  return { kind: error.kind, name, ...held };
}

/** The fields an answer to this refusal has beside `error`; none for one that only says why. */
export function refusedWith(error: Error): Record<string, unknown> {
  return { ...(error instanceof FieldRefusedError ? { field: error.field } : {}), ...kindOf(error) };
}
