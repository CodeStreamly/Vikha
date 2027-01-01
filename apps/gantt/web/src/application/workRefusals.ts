// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why the server refuses a change of the workspace's statuses, types or priorities, or of the priorities a project
 * works with, as GanttApp's forms read it.
 */
import type { WorkPriority, WorkStatus, WorkType } from '@vikha/domain';
import { ConflictError, RequestRefusedError } from './ports.ts';

/** What a refusal says beside its sentence. */
export interface WorkRefusal {
  /** The field it is at: `name`, `means`, `statuses`, `note`, `ids`; of a removal `id`, or `to` when tasks need another entry. */
  readonly field: string;
  /** What is wrong: a name `taken`, the `last` one, tasks that are others now (`changed`) and so on. */
  readonly kind: string;
  /** The type that could not do without the status, by its id. */
  readonly type: string;
  /** How many tasks have what nobody said an answer for. */
  readonly n: number;
  /** The keys of the tasks whose project does not work with their answer. */
  readonly keys: readonly string[];
}

/** A change the lists could not be worked by after, or one made over other tasks than the person was shown. */
export class WorkRefusedError extends RequestRefusedError {
  readonly field: WorkRefusal['field'] | null;
  readonly kind: WorkRefusal['kind'] | null;
  readonly type: WorkRefusal['type'] | null;
  readonly n: WorkRefusal['n'] | null;
  readonly keys: WorkRefusal['keys'] | null;
  override readonly name = 'WorkRefusedError';

  /** A refusal in the server's words, each part it does not say null. */
  constructor(message: string, { field, kind, type, n, keys }: Partial<WorkRefusal> = {}) {
    super(message);
    this.field = field ?? null;
    this.kind = kind ?? null;
    this.type = type ?? null;
    this.n = n ?? null;
    this.keys = keys ?? null;
  }
}

/** A change over an entry somebody else changed or removed meanwhile, which the form tells by what the entry is now. */
export class EntryChangedError extends ConflictError {
  /** The entry as it is; null when it is no more. */
  readonly now: WorkStatus | WorkType | WorkPriority | null;

  constructor(message: string, now: EntryChangedError['now']) {
    super(message);
    this.now = now;
  }
}
